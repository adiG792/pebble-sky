const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: tick } = require("node:timers/promises");
const { PebbleBrain, hearAtHome } = require("../app/pebble-brain");
const { wave } = require("../app/speech");

const pairing = {
  url: "http://pi.test:8766",
  deviceId: "02:aa:bb:cc:dd:ee",
  token: "secret",
};
const stream = (...chunks) =>
  new Response(
    [
      ...chunks.map((c) => "data: " + JSON.stringify({ choices: [c] })),
      "data: [DONE]",
      "",
    ].join("\n\n"),
    { headers: { "content-type": "text/event-stream" } },
  );
const says = (content) => stream({ delta: { content }, finish_reason: "stop" });
const calls = (steps) =>
  stream({
    delta: {
      tool_calls: [
        {
          index: 0,
          id: "call-" + steps[0].action,
          type: "function",
          function: { name: "desktop", arguments: JSON.stringify({ steps }) },
        },
      ],
    },
    finish_reason: "tool_calls",
  });
function brain(answers, options = {}) {
  const sent = [],
    log = [];
  const client = new PebbleBrain(
    "",
    {
      pairing,
      model: "quick",
      preferences: "Keep it short.",
      language: "en",
      arm() {},
      cancel() {},
      status() {},
      frame: async () => "data:image/jpeg;base64,AA==",
      act: async (steps) => log.push(["act", steps[0].action, steps[0].text]),
      done: (text) => log.push(["done", text]),
      error: (text) => log.push(["error", text]),
      ...options,
    },
    async (url, init) => {
      sent.push({
        url,
        headers: init.headers,
        body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
      });
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  );
  return { client, sent, log };
}

test("Pebble looks, acts and answers in one session, with its pairing and no key", async () => {
  const { client, sent, log } = brain([
    calls([{ action: "press", text: "down", effect: "none" }]),
    says("Moved down."),
  ]);
  await client.ask("Go down one row");
  assert.deepEqual(log, [
    ["act", "press", "down"],
    ["done", "Moved down."],
  ]);
  assert.equal(sent.length, 2);
  for (const { url, headers, body } of sent) {
    assert.equal(url, "http://pi.test:8766/pebble/desktop");
    assert.equal(headers["Device-Id"], pairing.deviceId);
    assert.equal(headers.Authorization, "Bearer secret");
    assert.equal(body.model, "quick");
    assert.equal(body.session, sent[0].body.session);
  }
});

test("warming up sends the very instructions of a later request, and nothing else", async () => {
  const { client, sent } = brain([new Response("{}"), says("Hello.")]);
  await client.warm();
  await client.ask("What is this page about?");
  const [warm, ask] = sent.map(({ body }) => body);
  assert.equal(warm.warm, true);
  assert.equal(warm.messages.length, 1);
  assert.deepEqual(warm.messages[0], ask.messages[0]);
  assert.deepEqual(warm.tools, ask.tools);
});

test("a Pi that is off, signed out or at its limit is explained in plain words", async () => {
  for (const [answer, words] of [
    [new TypeError("fetch failed"), /reach Pebble at home/],
    [new Response("", { status: 401 }), /Pair it again/],
    [new Response("", { status: 424 }), /signed out/],
    [new Response("", { status: 429 }), /limit/],
    [new Response("", { status: 503 }), /couldn’t think/],
  ]) {
    const { client, log } = brain([answer]);
    await client.ask("Summarize this page");
    assert.match(log[0][1], words);
    assert.doesNotMatch(log[0][1], /secret|pi\.test/);
  }
});

test("sound goes to the Pi as bare samples, and only words come back", async () => {
  const samples = Buffer.alloc(640, 7);
  let body;
  const text = await hearAtHome(
    pairing,
    wave(samples, 16000),
    new AbortController().signal,
    "en",
    async (url, init) => {
      assert.equal(url, "http://pi.test:8766/pebble/hear");
      assert.equal(init.headers.Authorization, "Bearer secret");
      body = init.body;
      return Response.json({ text: "Scroll down." });
    },
  );
  assert.equal(text, "Scroll down");
  assert.deepEqual(Buffer.from(body), samples);
});

test("the first part of a spoken request runs here, and the AI gets the rest", async () => {
  const { client, sent, log } = brain([
    Response.json({ text: "open safari and find cheap flights" }),
    says("Here you go."),
  ]);
  client.first = async (text) => {
    assert.equal(text, "open safari and find cheap flights");
    return { text: "find cheap flights" };
  };
  await client.ask(null, wave(Buffer.alloc(6400, 9), 16000));
  await tick();
  assert.deepEqual(log, [["done", "Here you go."]]);
  assert.equal(sent.length, 2);
  assert.match(JSON.stringify(sent[1].body.messages), /find cheap flights/);
  assert.doesNotMatch(JSON.stringify(sent[1].body.messages), /open safari/);
});
