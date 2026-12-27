const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { hub, readKey, sessionOf } = require("../bin/pebble-sky-hub");
const { inspectServer } = require("../app/connections");
const { Claude } = require("../app/cli");

const fake = path.join(__dirname, "fixtures", "fake-cli.js");
async function open(t, replies) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-hub-"));
  process.env.FAKE_LOG = path.join(dir, "log");
  process.env.FAKE_REPLIES = JSON.stringify(replies);
  fs.writeFileSync(process.env.FAKE_LOG, "");
  const engine = new Claude("claude", { command: [process.execPath, [fake]] });
  const server = hub({ key: "right", engines: { claude: engine } });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    engine.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${server.address().port}/v1`;
}

test("Pebble Sky connects to a hub like to any server, but only with its key", async (t) => {
  const root = await open(t, ["Red, blue."]);
  await assert.rejects(inspectServer(root, "wrong"), /needs a key/);
  const { models } = await inspectServer(root, "right");
  assert.deepEqual(models.map((m) => m.id).sort(), [
    "claude-careful",
    "claude-quick",
  ]);
  // The test that setup makes before it saves the server.
  const tested = await inspectServer(root, "right", fetch, "claude-quick");
  assert.equal(tested.models[0].sees, true);
});

test("a hub streams, and refuses what it doesn’t know", async (t) => {
  const root = await open(t, ["One. Two. Three."]);
  const ask = (body) =>
    fetch(root + "/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer right" },
      body: JSON.stringify(body),
    });
  const messages = [{ role: "user", content: "Count" }];
  const reply = await ask({ model: "claude-quick", stream: true, messages });
  assert.match(reply.headers.get("content-type"), /event-stream/);
  assert.match(await reply.text(), /"content":"One\. [\s\S]*\[DONE\]/);
  assert.equal((await ask({ model: "muse-quick", messages })).status, 404);
  assert.equal((await ask({ model: "claude-quick" })).status, 400);
});

test("the looks of one request share a session, two requests don’t", () => {
  const system = { role: "system", content: "S" };
  const ask = (text, ...more) => [
    system,
    { role: "user", content: [{ type: "text", text }, ...more] },
  ];
  const first = ask("Click", { type: "image_url" });
  const later = [
    ...ask("Click"),
    { role: "tool", content: "Executed" },
    { role: "user", content: [{ type: "text", text: "Updated" }] },
  ];
  assert.equal(sessionOf(first), sessionOf(later));
  assert.notEqual(sessionOf(first), sessionOf(ask("Type")));
});

test("the key is made once, for its owner only", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-key-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sub", "hub.json");
  const key = readKey(file);
  assert.equal(readKey(file), key);
  if (process.platform !== "win32")
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});
