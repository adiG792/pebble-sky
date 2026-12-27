// Opens Bob from a packaged app and checks that he is really drawn.
//   node scripts/start.js scripts/check-bob.js PATH/app.asar
const { app, BrowserWindow } = require("electron");
const { join, resolve } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const root = resolve(process.argv.at(-1));
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-unsafe-swiftshader");
app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 560,
    height: 78,
    frame: false,
    transparent: true,
    webPreferences: {
      preload: join(root, "app", "bob", "preload.js"),
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  const problems = [];
  window.webContents.on("console-message", ({ level, message }) => {
    if (level === "error") problems.push(message);
  });
  await window.loadFile(join(root, "app", "bob", "bob.html"));
  let colors = 0;
  for (let i = 0; i < 30 && colors < 200; i++) {
    await wait(1000);
    // His window without him is a dark box with only a few colors.
    const spot = { x: 246, y: 6, width: 68, height: 56 };
    const picture = await window.webContents.capturePage(spot);
    const bytes = picture.toBitmap();
    const seen = new Set();
    for (let at = 0; at < bytes.length; at += 4)
      seen.add(bytes.readUInt32LE(at));
    colors = seen.size;
  }
  console.log("Bob has " + colors + " colors.");
  // Some build machines can't draw 3D at all. There, his code still has to
  // load up to the point where it asks for a place to draw.
  const draws = await window.webContents.executeJavaScript(
    `!!document.createElement("canvas").getContext("webgl2")`,
  );
  if (!draws && problems.some((text) => /WebGL context/.test(text))) {
    console.log("This computer can't draw 3D. Bob's code loaded.");
    return app.exit(0);
  }
  if (colors < 200) console.error("Bob is missing.", problems.join("\n"));
  app.exit(colors < 200 ? 1 : 0);
});
