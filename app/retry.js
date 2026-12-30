const { setTimeout: delay } = require("node:timers/promises");

// A service that is busy or restarting often answers a moment later. Asking
// again is safe before a reply came, because nothing was clicked for it yet.
const passing = new Set([408, 425, 500, 502, 503, 504, 529]);
// The connection was there and broke. A wrong address or certificate stays.
const dropped = new Set([
  "ECONNRESET",
  "EPIPE",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
]);
const mostRetries = 2;
// Nobody waits longer than this for a second try, counted from the first.
const patience = 15000;
// Over a limit, only the service knows when it's worth asking again.
const longestWait = 10000;

function askedToWait(response) {
  const header = response.headers?.get?.("retry-after")?.trim();
  if (!header) return null;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

// How long to wait before the next try, or null if there shouldn't be one.
function pauseBefore(
  tries,
  { response, error },
  elapsed,
  random = Math.random,
) {
  if (tries > mostRetries) return null;
  let wait = 700 * 3 ** (tries - 1) * (0.75 + random() / 2);
  if (error) {
    if (!dropped.has(error.cause?.code)) return null;
  } else {
    const asked = askedToWait(response);
    if (response.status === 429) {
      if (asked === null) return null;
    } else if (!passing.has(response.status)) return null;
    if (asked !== null) {
      if (asked > longestWait) return null;
      wait = Math.max(wait, asked);
    }
  }
  return elapsed + wait > patience ? null : wait;
}

// Sends a request and, if that can help, sends it again. The last answer or
// error comes back as it is, so the caller explains it like any other.
async function persist(send, { signal, onRetry, pause = delay, now } = {}) {
  now ??= () => performance.now();
  const began = now();
  for (let tries = 1; ; tries++) {
    let response, error;
    try {
      response = await send();
      if (response.ok) return response;
    } catch (caught) {
      error = caught;
    }
    const wait = signal?.aborted
      ? null
      : pauseBefore(tries, { response, error }, now() - began);
    if (wait === null) {
      if (error) throw error;
      return response;
    }
    // Nobody reads this one. Give its connection back.
    response?.body?.cancel().catch(() => {});
    onRetry?.();
    await pause(wait, undefined, { signal });
  }
}

module.exports = { persist, pauseBefore, mostRetries };
