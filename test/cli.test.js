const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const cli = require("../app/cli");
const { CliBrain, checkCli } = require("../app/cli-brain");

const fake = path.join(__dirname, "fixtures", "fake-cli.js");
const kinds = { claude: cli.Claude, agy: cli.Agy, muse: cli.Muse };
const shot = "data:image/jpeg;base64,AAEC";
const plan = '{"steps":[{"action":"click","x":5,"y":6,"effect":"none"}]}';
const tools = [
  {
    type: "function",
    function: { name: "desktop", description: "Acts.", parameters: {} },
  },
];
const looks = (text, url = shot) => ({
  role: "user",
  content: [
    { type: "text", text },
    { type: "image_url", image_url: { url } },
  ],
});
// A tool that gives these replies, and what it was started with and asked.
function start(t, id, replies, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-fake-"));
  const file = path.join(dir, "log");
  fs.writeFileSync(file, "");
  Object.assign(process.env, {
    FAKE_LOG: file,
    FAKE_REPLIES: JSON.stringify(replies),
    ANTHROPIC_API_KEY: "secret",
    META_API_KEY: "secret",
  });
  const engine = new kinds[id](id, {
    command: [process.execPath, [fake]],
    ...options,
  });
  t.after(() => {
    engine.close();
    for (const name of ["ANTHROPIC_API_KEY", "META_API_KEY"])
      delete process.env[name];
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const log = () =>
    fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  return { engine, log, asked: () => log().filter((e) => e.asked) };
}
const ask = (engine, messages, more) =>
  cli.respond(engine, {
    model: "quick",
    stream: true,
    session: "one",
    messages: [{ role: "system", content: "Be brief." }, ...messages],
    tools,
    ...more,
  });
const chunks = async (response) =>
  (await response.text())
    .split("\n\n")
    .filter((part) => part.startsWith("data: {"))
    .map((part) => JSON.parse(part.slice(6)).choices[0]);

for (const id of Object.keys(kinds)) {
  test(`${id} answers in words or with steps, without any key`, async (t) => {
    const { engine, log, asked } = start(t, id, [plan, "All done."]);
    const first = await chunks(await ask(engine, [looks("Click it")]));
    assert.equal(first.at(-1).finish_reason, "tool_calls");
    const [call] = first.at(-1).delta.tool_calls;
    assert.equal(call.function.name, "desktop");
    assert.equal(call.function.arguments, plan);
    const second = await chunks(
      await ask(engine, [looks("Is it done?")], { session: "two" }),
    );
    assert.equal(
      second.map((c) => c.delta.content ?? "").join(""),
      "All done.",
    );
    assert.equal(second.at(-1).finish_reason, "stop");
    assert.match(JSON.stringify(asked()), /Click it/);
    for (const { keys } of log().filter((e) => e.started))
      assert.deepEqual(keys, []);
  });
}

test("a further look goes to the Claude that began, with only what is new", async (t) => {
  const { engine, asked } = start(t, "claude", [plan, "Done."]);
  const talk = [looks("Click it")];
  await (await ask(engine, talk)).text();
  talk[0].content.splice(1);
  talk.push(
    { role: "assistant", content: null, tool_calls: [] },
    { role: "tool", tool_call_id: "1", content: "Executed" },
    looks("Updated screen."),
  );
  await (await ask(engine, talk)).text();
  const [one, two] = asked();
  assert.equal(one.pid, two.pid);
  const said = JSON.stringify(two.asked);
  assert.match(said, /Result: Executed.*Updated screen/);
  assert.doesNotMatch(said, /Click it/);
});

test("Claude has no tools or settings of its own, and its instructions leave no file", async (t) => {
  const { engine, log } = start(t, "claude", ["Hi."]);
  await (await ask(engine, [looks("Hello")])).text();
  const [{ started }] = log().filter((e) => e.started);
  assert.equal(started[started.indexOf("--tools") + 1], "");
  assert.equal(started[started.indexOf("--setting-sources") + 1], "");
  assert.ok(started.includes("--strict-mcp-config"));
  assert.match(log().find((e) => e.system).system, /Be brief\.[\s\S]*Acts\./);
  const place = engine.place;
  engine.close();
  // On Windows the tool has to end first.
  for (let i = 0; i < 50 && fs.existsSync(place); i++) await wait(100);
  assert.equal(fs.existsSync(place), false);
});

test("Muse gets the picture as a file that is gone afterwards, and may use nothing", async (t) => {
  const { engine, log, asked } = start(t, "muse", ["Hi."]);
  await (await ask(engine, [looks("Hello")])).text();
  assert.deepEqual(asked()[0].images, ["AAEC"]);
  const [{ started }] = log().filter((e) => e.started);
  assert.equal(started[started.indexOf("--preset") + 1], "empty");
  assert.deepEqual(fs.readdirSync(engine.place), []);
});

test("agy may only read the folder with the picture", async (t) => {
  const { engine, log } = start(t, "agy", ["Hi."]);
  await (await ask(engine, [looks("Hello")])).text();
  const [{ started }] = log().filter((e) => e.started);
  const { permissions } = JSON.parse(
    started[started.indexOf("--settings") + 1],
  );
  // On Windows its rules have no drive letter and no backslashes.
  const place = engine.place.replace(/^[A-Z]:/i, "").replaceAll("\\", "/");
  assert.deepEqual(permissions.allow, [`read_file(${place}/*)`]);
  assert.ok(permissions.deny.includes("command(*)"));
  assert.deepEqual(fs.readdirSync(engine.place), []);
});

test("what went wrong becomes a status that says what to do", async (t) => {
  const status = async (id, reply, options) =>
    (await ask(start(t, id, [reply], options).engine, [looks("Hello")])).status;
  assert.equal(await status("claude", "ERROR Please run /login"), 424);
  assert.equal(await status("claude", "ERROR You've hit your limit"), 429);
  assert.equal(await status("claude", "DIE"), 503);
  assert.equal(await status("claude", "HANG", { wait: 300 }), 504);
  assert.equal(await status("muse", "SIGNED OUT"), 424);
  assert.equal(
    await status("claude", "Hi.", { command: ["/nowhere/claude", []] }),
    503,
  );
});

test("Stop ends the tool at once", async (t) => {
  const { engine, asked } = start(t, "claude", ["HANG"]);
  const stop = new AbortController();
  const response = cli.respond(
    engine,
    { model: "quick", stream: true, messages: [looks("Hello")] },
    stop.signal,
  );
  while (!asked().length) await new Promise((r) => setTimeout(r, 20));
  stop.abort();
  assert.equal((await response).status, 409);
  const [{ pid }] = asked();
  for (let i = 0; i < 100; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail("It still runs");
});

test("a picture from somewhere else is never passed on", async (t) => {
  const { engine, asked } = start(t, "claude", ["Hi."]);
  const response = await ask(engine, [
    looks("Hello", "https://example.com/a.png"),
  ]);
  assert.equal(response.status, 503);
  assert.equal(asked().length, 0);
});

test("steps are found behind words, in a fence and next to braces in text", () => {
  const inside = '{"steps":[{"action":"type","text":"a } \\" {"}]}';
  assert.equal(cli.stepsIn("Sure.\n```json\n" + inside + "\n```"), inside);
  assert.equal(cli.stepsIn("Use {braces} like this."), null);
});

test("a request in the app clicks and answers through the tool", async (t) => {
  const { engine } = start(t, "claude", [plan, "Clicked."]);
  const log = [];
  const client = new CliBrain(
    "",
    {
      provider: "claude",
      model: "quick",
      preferences: "",
      language: "en",
      arm() {},
      cancel() {},
      status() {},
      frame: async () => shot,
      act: async (steps) => void log.push(["act", steps[0].action]),
      done: (text) => log.push(["done", text]),
      error: (text) => log.push(["error", text]),
    },
    engine,
  );
  await client.ask("Click it");
  assert.deepEqual(log, [
    ["act", "click"],
    ["done", "Clicked."],
  ]);
});

test("choosing a tool first checks that it answers", async (t) => {
  assert.equal(
    await checkCli("claude", "quick", start(t, "claude", ["Ready."]).engine),
    undefined,
  );
  const problem = await checkCli(
    "muse",
    "quick",
    start(t, "muse", ["SIGNED OUT"]).engine,
  );
  assert.match(problem.text, /signed out/);
  assert.deepEqual(problem.values, { service: "Muse" });
});

test("a tool is found where its installer puts it, or where somebody says", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-find-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const name = process.platform === "win32" ? "muse.exe" : "muse";
  fs.writeFileSync(path.join(dir, name), "", { mode: 0o755 });
  assert.ok(cli.find("muse", { PATH: dir }));
  if (process.platform === "win32") {
    // Where Meta's installer puts it. A running app has the PATH from before.
    const muse = path.join(dir, "Programs", "muse");
    fs.mkdirSync(muse, { recursive: true });
    fs.writeFileSync(path.join(muse, "muse.cmd"), "");
    assert.deepEqual(cli.find("muse", { LOCALAPPDATA: dir, PATH: "" }), [
      path.join(muse, "muse.cmd"),
      [],
    ]);
  }
  const own = path.join(dir, name);
  assert.deepEqual(cli.find("claude", { PEBBLE_SKY_CLAUDE: own }), [own, []]);
  assert.equal(cli.find("claude", { PEBBLE_SKY_CLAUDE: own + "x" }), null);
});
