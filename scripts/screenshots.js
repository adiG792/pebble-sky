// Takes the pictures for the README from the real app, with made-up settings.
//   node scripts/start.js scripts/screenshots.js FOLDER
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const output = process.argv.at(-1);
fs.mkdirSync(output, { recursive: true });
app.setPath("userData", fs.mkdtempSync(join(tmpdir(), "pebble-sky-shots-")));
app.getPreferredSystemLanguages = () => ["en-US"];
require("../app/main");

const sample = {
  // The README shows it on a Mac, also when the pictures are taken elsewhere.
  platform: "darwin",
  shortcutKeys: ["⌃", "Space"],
  paired: false,
  configured: true,
  provider: "claude",
  model: "quick",
  version: require("../package.json").version,
  hears: "here",
  checksResults: true,
  clis: ["claude", "agy"],
  devices: {
    on: true,
    addresses: ["192.168.1.20:47615"],
    code: "482913",
    list: [{ id: "a", name: "Desk charm", online: true }],
  },
};
const entry = {
  at: Date.UTC(2026, 11, 28, 6, 42),
  request: "Tell Sam that Friday works",
  service: "Claude",
  pictures: 4,
  end: "done",
  said: "Sent it to Sam.",
  checked: "done",
  steps: [
    { action: "open", text: "Mail" },
    { action: "click" },
    { action: "type", length: 31 },
    { action: "asked", kind: "send", allowed: true },
    { action: "click" },
  ],
};
const page = (name) =>
  BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().endsWith(name),
  );
// Twice as sharp as this screen may be, and with see-through corners.
async function take(w, name) {
  const page = w.webContents.debugger;
  if (!page.isAttached()) {
    page.attach();
    await page.sendCommand("Emulation.setDefaultBackgroundColorOverride", {
      color: { r: 0, g: 0, b: 0, a: 0 },
    });
  }
  const [width, height] = w.getContentSize();
  await page.sendCommand("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await wait(700);
  const { data } = await page.sendCommand("Page.captureScreenshot");
  fs.writeFileSync(join(output, name + ".png"), data, "base64");
  await page.sendCommand("Emulation.clearDeviceMetricsOverride");
  console.log(name, width, height);
}

app.whenReady().then(async () => {
  try {
    await wait(9000);
    const setup = page("setup.html");
    const inSetup = (code) => setup.webContents.executeJavaScript(code, true);
    await take(setup, "setup-welcome");
    await inSetup(
      `Object.assign(prefs, { paired: false, clis: ["claude", "agy"] }); go("ai")`,
    );
    await wait(1500);
    await take(setup, "setup-ai");
    await inSetup(`go("cli")`);
    await wait(1500);
    await take(setup, "setup-cli");

    const bar = page("bar.html");
    const inBar = (code) => bar.webContents.executeJavaScript(code, true);
    bar.show();
    await inBar(`document.documentElement.classList.remove("win", "linux")`);
    await inBar(`applyPrefs({ ...prefs, ...${JSON.stringify(sample)} })`);
    await wait(800);
    await take(bar, "bar");
    await inBar(`shownEntry = ${JSON.stringify(entry)}`);
    for (const name of [
      "main",
      "ai",
      "switch",
      "devices",
      "ask",
      "more",
      "long",
      "entry",
    ]) {
      await inBar(
        `applyPrefs({ ...prefs, ...${JSON.stringify(sample)} }); openSettings("${name}")`,
      );
      await wait(900);
      await take(bar, "settings-" + name);
    }

    const bob = page("bob.html");
    bob.setContentProtection(false);
    for (const [name, event] of [
      ["idle", { state: "idle", bubble: "" }],
      ["listening", { state: "listening", bubble: "Open my calendar" }],
      ["working", { state: "working", bubble: "Clicking New event" }],
      ["done", { state: "done", bubble: "Added lunch on Friday" }],
    ]) {
      bob.webContents.send("bob:event", event);
      await wait(1500);
      await take(bob, "bob-" + name);
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
