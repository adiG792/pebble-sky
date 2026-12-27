const { test } = require("node:test");
const assert = require("node:assert/strict");
const { local, validate, validateModel } = require("../app/commands");
const { finished } = require("../app/complete");
const { setOption } = require("../app/options");
const reflex = require("../app/reflex");
const { installedApps, runSystem, systemCommand } = require("../app/system");
const { website } = require("../app/web");

const mac = (text) => local(text, "en", "darwin");

test("clear addresses, known sites and named searches open at once", () => {
  for (const [text, url, browser] of [
    ["Go to github.com/Foo/Bar", "https://github.com/Foo/Bar"],
    ["open YouTube", "https://www.youtube.com/"],
    ["Uh, open gmail please", "https://mail.google.com/"],
    ["visit bbc.co.uk in Safari", "https://bbc.co.uk/", "Safari"],
    [
      "search youtube for lofi beats in Chrome",
      "https://www.youtube.com/results?search_query=lofi%20beats",
      "Google Chrome",
    ],
    ["google cats & dogs", "https://www.google.com/search?q=cats%20%26%20dogs"],
  ]) {
    const step = mac(text);
    assert.equal(step?.url, url, text);
    assert.equal(step.browser, browser, text);
    validate([step]);
  }
  for (const text of [
    "open notes.txt",
    "search for invoices",
    "google docs",
    "open the second video",
    "go to the next page",
    "open file:///etc/passwd",
    "open https://user:pass@example.com",
  ])
    assert.equal(mac(text)?.url, undefined, text);
});

test("an address or a system command never comes from the AI", () => {
  for (const step of [
    { action: "open", text: "x", url: "https://example.com", effect: "none" },
    { action: "system", text: "mute", effect: "none" },
  ])
    assert.throws(() => validateModel([step]), /Unsupported/);
  for (const url of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "http://a:b@c.d",
  ])
    assert.throws(() => validate([{ action: "open", text: "x", url }]));
  assert.throws(() => validate([{ action: "system", text: "erase" }]));
});

test("a Mac changes sound, music and appearance with fixed scripts", async () => {
  for (const [text, name] of [
    ["what's the battery", "battery"],
    ["dark mode", "dark"],
    ["turn it up", "louder"],
    ["pause the music", "pause"],
    ["skip this song", "skip"],
  ])
    assert.equal(mac(text)?.text, name, text);
  assert.equal(local("dark mode", "en", "linux"), undefined);
  for (const text of ["pause", "play", "next", "volume 140", "quit everything"])
    assert.notEqual(mac(text)?.action, "system", text);

  const ran = [];
  const exec = async (file, args) => {
    ran.push([file, ...args]);
    return {
      stdout: "Now drawing from 'AC Power'\n -Battery-0 81%; charging;",
    };
  };
  assert.deepEqual(await runSystem(mac("battery"), undefined, exec), [
    "Battery at {percent}%, plugged in.",
    { percent: "81" },
  ]);
  await runSystem(
    systemCommand("quit foo", { foo: ['Foo" & "x'] }),
    undefined,
    exec,
  );
  // The name is an argument. It can't become part of the script.
  assert.doesNotMatch(ran[1][2], /Foo/);
  assert.equal(ran[1][3], 'Foo" & "x');
  await assert.rejects(
    runSystem({ text: "volume", level: '1" & "x' }, undefined, exec),
  );
});

test("installed apps are found by the name people say", () => {
  const found = installedApps(
    [
      "Figma.app",
      "Visual Studio Code.app",
      "Notes.app",
      ".Hidden.app",
      "x",
      'a"b.app',
    ],
    (name) => name === "notes",
  );
  assert.deepEqual(found, {
    figma: ["Figma"],
    "visual studio code": ["Visual Studio Code"],
  });
});

test("the plain beginning of a request runs without the AI", () => {
  const lead = (text) => {
    const { steps, rest } = reflex.lead(text, mac);
    return [steps.map(({ words }) => words), rest];
  };
  assert.deepEqual(lead("open safari and go to youtube.com then scroll down"), [
    ["open safari", "go to youtube.com"],
    "scroll down",
  ]);
  assert.deepEqual(lead("Open Slack and message Bob I’m late"), [
    ["Open Slack"],
    "message Bob I’m late",
  ]);
  for (const text of [
    "open notes and calendar",
    "google how to open and close a valve",
    "type hello and open the door",
    "don't open safari and tell me why",
    "send this and open safari",
  ])
    assert.deepEqual(lead(text), [[], text], text);
});

test("what already ran is left out only if the words are still the same", () => {
  assert.equal(
    reflex.without("open safari", "Open Safari, and find shoes."),
    "find shoes.",
  );
  assert.equal(
    reflex.without("open safari", "open Slack and find shoes"),
    null,
  );
  assert.equal(reflex.harmless(mac("open safari")), true);
  assert.equal(reflex.harmless(mac("scroll down")), false);
});

test("only a plain name is pressed without the AI", () => {
  assert.equal(reflex.named("Click the Save button"), "save");
  assert.equal(reflex.named("tap on Continue"), "continue");
  for (const text of [
    "click the second one",
    "click 3",
    "click the blue icon",
    "click it",
    "click next to the title",
    "clicking",
  ])
    assert.equal(reflex.named(text), undefined, text);
  assert.equal(reflex.clears("Clear my drawings"), true);
  assert.equal(reflex.clears("clear my history"), false);
});

test("a whole sentence ends sooner than one that hangs", () => {
  for (const text of ["Summarize this page", "reply is fine? no. close it"])
    assert.equal(typeof finished(text, "en"), "boolean");
  assert.equal(finished("Summarize this page", "en"), true);
  for (const text of [
    "Open the",
    "send an email to",
    "find shoes and",
    "wait,",
  ])
    assert.equal(finished(text, "en"), false, text);
});

test("action speed also keeps the older setting in step", () => {
  assert.equal(setOption({}, "pace", "deliberate").slow, true);
  assert.equal(setOption({ slow: true }, "pace", "fast").slow, false);
  assert.throws(() => setOption({}, "pace", "warp"));
});

test("a website step has nothing but a page to open", () => {
  assert.deepEqual(website("go to example.com"), {
    action: "open",
    text: "example.com",
    url: "https://example.com/",
  });
});
