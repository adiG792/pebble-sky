const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Record } = require("../app/record");
const { translate, tables } = require("../app/i18n");
const did = require("../app/did");

const tr = (text, values) => translate("en", text, values);
function place(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-sky-record-"));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  return path.join(folder, "record.json");
}
function clock() {
  let time = Date.UTC(2026, 11, 30, 9);
  return () => (time += 1000);
}

test("a request is kept with its steps, questions and end, but never typed text", () => {
  const record = new Record({ now: clock() });
  record.start("Tell Sam I’m late");
  record.picture("Claude");
  record.steps([
    { action: "click", x: 5, y: 5, effect: "none" },
    { action: "type", text: "I’m late 😀, code 4821" },
  ]);
  record.asked("send", true);
  record.steps([{ action: "press", text: "enter" }]);
  record.checked("done");
  record.end("done", "Sent.");
  const [entry] = record.list();
  assert.doesNotMatch(JSON.stringify(entry), /4821|\bx\b/);
  const text = did.entryText(entry, tr, "en-US");
  for (const line of [
    "Tell Sam I’m late",
    "- Clicked",
    "- Typed 21 characters",
    "- Asked you before sending · You allowed it",
    "- Pressed enter",
    "Checked. Everything is there.",
    "Sent.",
    "1 picture of your screen went to Claude.",
  ])
    assert(text.includes(line), line + "\n" + text);
});

test("a new request ends the one before, and an empty one leaves nothing", () => {
  const record = new Record({ now: clock() });
  record.start("First");
  record.start("Second");
  record.end("reply", "Yes.");
  record.end("done"); // Nothing is open any more.
  record.start("");
  record.end("note", "Numbers hidden.");
  assert.deepEqual(
    record.list().map((e) => [e.request, e.end]),
    [
      ["Second", "reply"],
      ["First", "stopped"],
    ],
  );
  // A live conversation has no words, but its steps still count.
  record.steps([{ action: "scroll", dy: -200 }]);
  record.end("done");
  const [live] = record.list();
  assert.equal(did.requestWords(live, tr), "A spoken request");
  assert.equal(did.stepWords(live.steps[0], tr), "Scrolled up");
});

test("it stays in memory until somebody wants to keep it", (t) => {
  const file = place(t);
  const record = new Record({ now: clock() });
  record.open(file, false);
  record.start("Open Notes");
  record.end("done");
  assert.equal(fs.existsSync(file), false);
  record.setKeep(true);
  if (process.platform !== "win32")
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  record.start("Scroll down");
  record.end("done");

  const next = new Record();
  next.open(file, true);
  assert.deepEqual(
    next.list().map((e) => e.request),
    ["Scroll down", "Open Notes"],
  );
  next.clear();
  assert.deepEqual([next.list(), fs.existsSync(file)], [[], false]);
  next.start("Again");
  next.end("done");
  next.setKeep(false);
  assert.equal(fs.existsSync(file), false);
  assert.equal(next.list().length, 1);
});

test("a damaged file is no reason to fail, and old entries make room", (t) => {
  const file = place(t);
  for (const text of ["{", "null", '[{"at":1}, 5]']) {
    fs.writeFileSync(file, text);
    const record = new Record();
    record.open(file, true);
    assert.deepEqual(record.list(), []);
  }
  const record = new Record({ now: clock() });
  for (let i = 0; i < 60; i++) {
    record.start("Request " + i);
    record.steps(Array(150).fill({ action: "click" }));
    record.steps(Array(150).fill({ action: "click" }));
    record.end("done", "a".repeat(2000));
  }
  const list = record.list();
  assert.deepEqual([list.length, list[0].request], [50, "Request 59"]);
  assert.equal(list[0].steps.length, 200);
  assert(list[0].said.length <= 300);
});

test("a picture that never left the computer isn't said to have", () => {
  const record = new Record();
  record.start("What is this?");
  record.picture(null);
  record.end("reply", "A chart.");
  assert.equal(
    did.picturesWords(record.list()[0], tr),
    "Pictures of your screen stayed on this computer.",
  );
  assert.equal(
    did.picturesWords({ pictures: 0 }, tr),
    "No picture of your screen was sent.",
  );
});

test("everything the record says is translated", () => {
  const { stepNames, askedNames, endNames, checkNames } = did;
  for (const [locale, table] of Object.entries(tables))
    for (const words of [stepNames, askedNames, endNames, checkNames])
      for (const text of Object.values(words))
        assert(Object.hasOwn(table, text), locale + ": " + text);
  // Anything from another version still says something.
  assert.equal(
    did.stepWords({ action: "toString" }, tr),
    "Worked on the screen",
  );
  assert.equal(did.endWords({ end: "constructor" }, tr), "Stopped");
});
