const test = require("node:test");
const assert = require("node:assert/strict");
const { persist, pauseBefore } = require("../app/retry");

const answer = (status, headers) => new Response("", { status, headers });
const broken = (code) =>
  Object.assign(new TypeError("fetch failed"), { cause: { code } });

function service(...replies) {
  const waits = [];
  let sent = 0;
  const send = async () => {
    const reply = replies[Math.min(sent++, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const pause = async (ms) => void waits.push(ms);
  return { send, pause, waits, sent: () => sent };
}

test("a service that is busy for a moment gets asked again", async () => {
  for (const first of [answer(503), answer(529), broken("ECONNRESET")]) {
    const s = service(first, answer(200));
    let told = 0;
    const got = await persist(s.send, {
      pause: s.pause,
      onRetry: () => told++,
    });
    assert.equal(got.status, 200);
    assert.deepEqual([s.sent(), told, s.waits.length], [2, 1, 1]);
  }
});

test("it gives up after two more tries and hands back the last answer", async () => {
  const s = service(answer(500));
  assert.equal((await persist(s.send, s)).status, 500);
  assert.equal(s.sent(), 3);
  assert(s.waits[1] > s.waits[0]);
  const down = service(broken("ECONNRESET"));
  await assert.rejects(persist(down.send, down), /fetch failed/);
  assert.equal(down.sent(), 3);
});

test("what another try can't change is reported at once", async () => {
  for (const status of [400, 401, 402, 403, 404, 422, 429]) {
    const s = service(answer(status));
    assert.equal((await persist(s.send, s)).status, status);
    assert.equal(s.sent(), 1, status);
  }
  for (const code of ["ENOTFOUND", "CERT_HAS_EXPIRED", undefined]) {
    const s = service(broken(code));
    await assert.rejects(persist(s.send, s));
    assert.equal(s.sent(), 1, code);
  }
});

test("a limit is only waited for when the service says how long, and it's short", async () => {
  const soon = service(answer(429, { "Retry-After": "3" }), answer(200));
  assert.equal((await persist(soon.send, soon)).status, 200);
  assert(soon.waits[0] >= 3000);
  const later = service(answer(429, { "Retry-After": "3600" }));
  assert.equal((await persist(later.send, later)).status, 429);
  assert.equal(later.sent(), 1);
  const date = new Date(Date.now() + 5000).toUTCString();
  const wait = pauseBefore(
    1,
    { response: answer(503, { "Retry-After": date }) },
    0,
  );
  assert(wait > 3000 && wait < 6000);
});

test("nobody waits long: a slow failure isn't tried again", () => {
  const response = answer(504);
  assert.equal(typeof pauseBefore(1, { response }, 0), "number");
  assert.equal(pauseBefore(1, { response }, 14900), null);
  assert.equal(pauseBefore(3, { response }, 0), null);
});

test("Stop ends the wait and nothing is sent again", async () => {
  const stopped = new AbortController();
  let sent = 0;
  const waiting = persist(
    async () => {
      sent++;
      setImmediate(() => stopped.abort());
      return answer(503);
    },
    { signal: stopped.signal },
  );
  await assert.rejects(waiting, { name: "AbortError" });
  assert.equal(sent, 1);
});
