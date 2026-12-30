const test = require("node:test");
const assert = require("node:assert/strict");
const { CustomGateway } = require("../app/vercel");
const { CliBrain } = require("../app/cli-brain");
const {
  worthChecking,
  question,
  verdict,
  told,
} = require("../app/finish-check");

const image = "data:image/jpeg;base64,AA==";
let ids = 0;
const says = (content) =>
  Response.json({
    choices: [
      { finish_reason: "stop", message: { role: "assistant", content } },
    ],
  });
const does = (...steps) =>
  Response.json({
    choices: [
      {
        finish_reason: "tool_calls",
        message: {
          role: "assistant",
          tool_calls: [
            {
              id: "call-" + ++ids,
              type: "function",
              function: {
                name: "desktop",
                arguments: JSON.stringify({ steps }),
              },
            },
          ],
        },
      },
    ],
  });
const click = (x) => ({ action: "click", effect: "none", x, y: 200 });

function agent(replies, options = {}) {
  const log = {
    sent: [],
    acts: [],
    answers: [],
    errors: [],
    states: [],
    checked: [],
  };
  const client = new CustomGateway(
    "sample",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "vision/model",
      preferences: "",
      checkResult: "long",
      arm() {},
      cancel() {},
      status: (text) => log.states.push(text),
      frame: async () => image,
      act: async (steps) => void log.acts.push(steps),
      done: (text) => log.answers.push(text),
      error: (message) => log.errors.push(message),
      checked: (kind) => log.checked.push(kind),
      ...options,
    },
    async (_, { body }) => {
      log.sent.push(JSON.parse(body));
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return typeof reply === "function" ? reply() : reply;
    },
  );
  client.pause = async () => {};
  return { client, log };
}
const longTask = () => [does(click(100)), does(click(200)), does(click(300))];
const words = (message) => message.content[0].text ?? message.content;

test("a longer request gets one more look, in a conversation of its own", async () => {
  const { client, log } = agent([
    ...longTask(),
    says("Added it."),
    says("DONE"),
  ]);
  await client.ask("Add lunch with Sam on Friday");
  assert.deepEqual(log.answers, ["Added it."]);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.checked, ["done"]);
  assert(log.states.includes("Checking…"));
  const check = log.sent.at(-1);
  // It can't act, and sees what ran and not the conversation before.
  assert.equal(check.tools, undefined);
  assert.equal(check.messages.length, 2);
  const text = words(check.messages[1]);
  assert.match(text, /Add lunch with Sam on Friday/);
  assert.match(text, /- click at 10% across, 20% down\n- click at 20%/);
  assert.equal(check.messages[1].content[1].image_url.url, image);
});

test("a missing part is done once more, and only that", async () => {
  const { client, log } = agent([
    ...longTask(),
    says("Done."),
    says("MISSING: the time is still 9:00"),
    does(click(400)),
    says("Now it says 12:30."),
    says("DONE"),
  ]);
  await client.ask("Add lunch at 12:30");
  assert.equal(log.acts.length, 4);
  assert.deepEqual(log.answers, ["Now it says 12:30."]);
  assert.deepEqual(log.checked, ["missing", "done"]);
  const again = log.sent[5].messages;
  assert.match(words(again.at(-1)), /the time is still 9:00/);
  assert.match(words(again.at(-1)), /Don't repeat/);
  assert.ok(again.at(-1).content.some((c) => c.image_url));
  assert.ok(log.sent[5].tools);
  // Its own answer came before, and earlier pictures are gone.
  assert.equal(again.at(-2).content, "Done.");
  assert.equal(
    again.flatMap((m) => m.content).filter((c) => c?.image_url).length,
    1,
  );
});

test("the second time, the person hears what may be missing", async () => {
  const { client, log } = agent([
    ...longTask(),
    says("Done."),
    says("MISSING: nobody is invited"),
    says("Everything is there."),
    says("MISSING: nobody is invited"),
  ]);
  await client.ask("Invite Sam to lunch");
  assert.deepEqual(log.answers, [
    "Everything is there.\n\nPebble checked. This may still be missing: nobody is invited",
  ]);
  assert.equal(log.acts.length, 3);
});

test("what the picture can't show is said, not guessed", async () => {
  const { client, log } = agent([
    ...longTask(),
    says("Saved."),
    says("UNSURE: whether the file was saved"),
  ]);
  await client.ask("Save it");
  assert.match(log.answers[0], /^Saved\.\n\nPebble checked, but can’t tell/);
});

test("nothing more happens once the person uses the computer again", async () => {
  const { client, log } = agent(
    [...longTask(), says("Done."), says("MISSING: the title")],
    { rest: () => async () => false },
  );
  await client.ask("Rename it");
  assert.equal(log.acts.length, 3);
  assert.match(log.answers[0], /still be missing: the title$/);
});

test("a check that fails or makes no sense leaves the answer alone", async () => {
  for (const reply of [
    new TypeError("fetch failed"),
    Response.json({}, { status: 500 }),
    Response.json({}, { status: 500 }),
    says("Looks good to me!"),
    does(click(900)),
  ]) {
    const { client, log } = agent([
      ...longTask(),
      says("Done."),
      reply,
      says("nothing"),
      says("nothing"),
    ]);
    await client.ask("Tidy up");
    assert.deepEqual(log.answers, ["Done."]);
    assert.deepEqual(log.errors, []);
    // A call in the reply to a check is never carried out.
    assert.equal(log.acts.length, 3);
  }
});

test("short requests, questions and people who turned it off get no check", async () => {
  for (const [replies, options] of [
    [[does(click(1)), says("Done.")], {}],
    [[says("It’s 9:41.")], { checkResult: "always" }],
    [[...longTask(), says("Which Sam do you mean?")], {}],
    [[...longTask(), says("Done.")], { checkResult: "never" }],
    [[...longTask(), says("Done.")], { checkResult: undefined }],
  ]) {
    const count = replies.length;
    const { client, log } = agent(replies, options);
    await client.ask("Do it");
    assert.equal(log.sent.length, count);
    assert.deepEqual(log.checked, []);
    assert.equal(log.answers.length, 1);
  }
  const mode = "always";
  assert.equal(worthChecking({ mode, turns: 1, answer: "Done." }), true);
  assert.equal(worthChecking({ mode, turns: 1, answer: "哪一个？" }), false);
});

test("Stop during the check ends the request without an answer", async () => {
  const held = Promise.withResolvers();
  const { client, log } = agent([
    ...longTask(),
    says("Done."),
    () => held.promise,
  ]);
  const asked = client.ask("Clean up");
  while (log.sent.length < 5) await new Promise(setImmediate);
  client.interrupt();
  held.resolve(says("MISSING: everything"));
  await asked;
  assert.deepEqual(log.answers, []);
  assert.equal(log.acts.length, 3);
});

test("the limit on looks counts for the part that was missing too", async () => {
  const { client, log } = agent(
    [...longTask(), says("Done."), says("MISSING: the title")],
    { rounds: 4 },
  );
  await client.ask("Rename it");
  assert.equal(log.sent.length, 5);
  assert.match(log.answers[0], /the title$/);
  const short = agent(longTask(), { rounds: 2 });
  await short.client.ask("Rename it");
  assert.match(short.log.errors[0], /^Paused · This is taking a while/);
});

test("a tool in the terminal keeps its instructions, so one that waits can answer", async () => {
  const seen = [];
  const replies = [
    ...[100, 200, 300].map((x) => JSON.stringify({ steps: [click(x)] })),
    "Done.",
    "DONE",
  ];
  const engine = {
    warm() {},
    async *answer({ session, system, talk }) {
      seen.push({ session, system, talk });
      yield replies.shift();
    },
  };
  const answers = [];
  const client = new CliBrain(
    "",
    {
      provider: "claude",
      model: "quick",
      preferences: "",
      checkResult: "long",
      arm() {},
      cancel() {},
      status() {},
      frame: async () => image,
      act: async () => {},
      done: (text) => answers.push(text),
      error: assert.fail,
    },
    engine,
  );
  await client.ask("Tidy up");
  assert.deepEqual(answers, ["Done."]);
  assert.equal(seen.length, 5);
  assert.equal(new Set(seen.map((s) => s.system)).size, 1);
  assert.equal(new Set(seen.slice(0, 4).map((s) => s.session)).size, 1);
  assert.notEqual(seen[4].session, seen[0].session);
  assert.equal(seen[4].talk.length, 1);
});

test("a list of steps that came as text is read, and checked like any other", async () => {
  const asText = (steps) =>
    Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            role: "assistant",
            tool_calls: [
              {
                id: "call-" + ++ids,
                type: "function",
                function: {
                  name: "desktop",
                  arguments: JSON.stringify({ steps }),
                },
              },
            ],
          },
        },
      ],
    });
  const good = agent([asText(JSON.stringify([click(5)])), says("Done.")]);
  await good.client.ask("Click it");
  assert.deepEqual(good.log.acts, [[click(5)]]);
  for (const steps of [
    "[{",
    "click",
    JSON.stringify([{ action: "click", x: 5, y: 5 }]), // without its effect
    JSON.stringify([{ action: "system", text: "sleep", effect: "none" }]),
  ]) {
    const bad = agent([asText(steps), asText(steps)]);
    await bad.client.ask("Click it");
    assert.deepEqual(bad.log.acts, []);
    assert.equal(bad.log.errors.length, 1);
  }
});

test("only the four answers count, and only with something to say", () => {
  assert.deepEqual(verdict("DONE"), { kind: "done" });
  assert.deepEqual(verdict("**DONE.** All there."), { kind: "done" });
  assert.deepEqual(verdict("MISSING: the  title\n\nBecause…"), {
    kind: "missing",
    what: "the title",
  });
  assert.deepEqual(verdict("MISSING：标题"), { kind: "missing", what: "标题" });
  assert.deepEqual(verdict("STOPPED"), { kind: "stopped" });
  for (const text of ["", "MISSING", "Done", "DONEZO", "I think DONE", null])
    assert.equal(verdict(text), null, text);
  assert(verdict("UNSURE: " + "a".repeat(900)).what.length <= 200);
});

test("the question holds the last steps that changed something, and short text", () => {
  const steps = [
    { action: "wait" },
    { action: "label", text: "Here", x: 1, y: 1 },
    ...Array.from({ length: 40 }, () => click(500)),
    { action: "type", text: "word ".repeat(200) },
  ];
  const [{ text }] = question({ request: "", steps, answer: "ok", image });
  assert.equal(text.match(/^- /gm).length, 30);
  assert(text.length < 4500);
  assert.match(text, /A spoken request/);
  assert.equal(told({ action: "scroll", dy: 300 }), "scroll down");
});
