const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  eventsWsUrl,
  loadConfig,
  mapPebbleEvent,
  moodToState,
  normalizeBaseUrl,
} = require("../app/pebble-bridge");

test("URL normalization and Pebble endpoints", () => {
  assert.equal(
    normalizeBaseUrl("192.168.1.20:8766"),
    "http://192.168.1.20:8766",
  );
  assert.equal(
    eventsWsUrl("http://192.168.1.20:8766/"),
    "ws://192.168.1.20:8766/pebble/events",
  );
});

test("moodToState maps Pebble moods to Bob 3D states", () => {
  assert.equal(moodToState("listening"), "listening");
  assert.equal(moodToState("thinking"), "working");
  assert.equal(moodToState("asking"), "needs_attention");
  assert.equal(moodToState("celebrate"), "dance");
  assert.equal(moodToState("happy"), "done");
  assert.equal(moodToState("sorry"), "failed");
  assert.equal(moodToState("asleep"), "sleep");
  assert.equal(moodToState("unknown"), "idle");
});

test("mapPebbleEvent maps snapshot, focus, mood, and transcript", () => {
  const ev = mapPebbleEvent({
    type: "snapshot",
    mood: "thinking",
    focus: { active: true, task: "Ship Pebble Sky", dev: true },
    transcript: { you: "open safari", pebble: "", speaking: false },
  });
  assert.equal(ev.focus.task, "Ship Pebble Sky");
  assert.equal(ev.state, "working");
  assert.equal(ev.bubble, '"open safari"');
  assert.equal(
    mapPebbleEvent({ type: "mac_command", command: "open Safari" }),
    null,
  );
});

test("loadConfig reads existing ~/.config/pebble/notch.json shape", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-sky-"));
  const file = path.join(dir, "notch.json");
  try {
    fs.writeFileSync(
      file,
      JSON.stringify({
        url: "192.168.1.20:8766",
        deviceId: "02:AA:BB:CC:DD:EE",
        token: "tok123",
      }),
    );
    assert.deepEqual(loadConfig(file), {
      url: "http://192.168.1.20:8766",
      deviceId: "02:aa:bb:cc:dd:ee",
      token: "tok123",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
