const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const WebSocket = require("ws");
const { Devices, nearby } = require("../app/devices");

async function open(t, options = {}) {
  const log = [];
  const devices = new Devices({
    list: [],
    save: (list) => log.push(["save", JSON.stringify(list)]),
    listen: () => log.push(["listen"]),
    stop: () => log.push(["stop"]),
    ask: (text) => log.push(["ask", text]),
    changed() {},
    name: "Desk",
    at: 0,
    ...options,
  });
  await devices.start();
  t.after(() => devices.close());
  const home = `127.0.0.1:${devices.at}`;
  const pair = (body, headers) =>
    fetch(`http://${home}/v1/pair`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  const connect = (token, headers) =>
    new WebSocket(`ws://${home}/v1/connect`, {
      headers: { Authorization: "Bearer " + token, ...headers },
    });
  return { devices, log, home, pair, connect };
}
// Collects messages, so none is missed between two waits.
function inbox(ws) {
  const got = [];
  let wake;
  ws.on("message", (data) => {
    got.push(JSON.parse(String(data)));
    wake?.();
  });
  return async () => {
    while (!got.length) await new Promise((resolve) => (wake = resolve));
    return got.shift();
  };
}

test("a paired device starts, stops and asks, and hears how it goes", async (t) => {
  const { devices, log, pair, connect } = await open(t);
  devices.pair();
  const { digits } = devices.code;
  const reply = await pair({ code: digits, name: "Charm\n" });
  const { token, id } = await reply.json();
  // The token itself is never saved.
  assert.ok(!log[0][1].includes(token));
  assert.equal((await pair({ code: digits })).status, 403, "works once");

  const ws = connect(token);
  const next = inbox(ws);
  assert.deepEqual(await next(), {
    type: "hello",
    app: "Pebble Sky",
    protocol: 1,
    computer: "Desk",
  });
  assert.equal((await next()).state, "idle");
  assert.equal(devices.status().list[0].online, true);
  devices.tell("working", "Looking…");
  assert.deepEqual(await next(), {
    type: "state",
    state: "working",
    text: "Looking…",
  });
  for (const message of [
    { type: "listen" },
    { type: "ask", text: "  open\nnotes " },
    { type: "stop" },
    { type: "approve" },
  ])
    ws.send(JSON.stringify(message));
  assert.deepEqual(await next(), { type: "error", error: "unknown_message" });
  assert.deepEqual(log.slice(1), [["listen"], ["ask", "open notes"], ["stop"]]);

  const gone = once(ws, "close");
  devices.remove(id);
  await gone;
  const [refused] = await once(connect(token), "error");
  assert.match(refused.message, /401/);
});

test("nothing pairs without a code, and five wrong ones end it", async (t) => {
  const { devices, pair } = await open(t);
  assert.equal((await pair({ code: "000000" })).status, 403);
  devices.pair();
  const { digits } = devices.code;
  const wrong = digits === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) await pair({ code: wrong });
  assert.equal((await pair({ code: digits })).status, 403);
  assert.equal(devices.list.length, 0);
});

test("web pages, strangers and floods are turned away", async (t) => {
  const { devices, home, pair, connect } = await open(t);
  devices.pair();
  const { digits } = devices.code;
  const page = { Origin: "https://example.com" };
  assert.equal((await pair({ code: digits }, page)).status, 403);
  const { token } = await (await pair({ code: digits })).json();
  const [refused] = await once(connect(token, page), "error");
  assert.match(refused.message, /401/);
  assert.match(
    (await once(connect("x".repeat(43)), "error"))[0].message,
    /401/,
  );
  assert.equal((await fetch(`http://${home}/settings`)).status, 404);
  const ws = connect(token);
  await once(ws, "open");
  for (let i = 0; i < 40; i++) ws.send('{"type":"ping"}');
  assert.equal((await once(ws, "close"))[0], 1008);
});

test("only addresses of a home network may connect", () => {
  for (const ip of [
    "127.0.0.1",
    "192.168.1.9",
    "::ffff:10.0.0.2",
    "100.90.1.1",
  ])
    assert.ok(nearby(ip), ip);
  for (const ip of ["8.8.8.8", "::ffff:172.32.0.1", "2001:db8::1", "100.1.1.1"])
    assert.ok(!nearby(ip), ip);
});
