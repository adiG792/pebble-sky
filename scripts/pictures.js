// Puts the README's pictures together from what screenshots.js and portraits.js
// took from the real app.
//   node scripts/start.js scripts/pictures.js SHOTS docs/images
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const { join } = require("node:path");

const [shots, output] = process.argv.slice(-2);
const at = (name) =>
  "data:image/png;base64," +
  fs.readFileSync(join(shots, name + ".png"), "base64");
const base = `*{box-sizing:border-box;margin:0}
body{background:transparent;color:#f8fafc;font-family:-apple-system,"SF Pro Display","Segoe UI",Inter,"DejaVu Sans",sans-serif}
#card{position:relative;overflow:hidden;border-radius:28px;background:
radial-gradient(60% 95% at 92% -8%,#8b5cf6 0,#6d3fd944 45%,transparent 72%),
radial-gradient(55% 90% at 4% 112%,#4f35c4 0,#4f35c433 48%,transparent 74%),#0a0912}`;

const pictures = {
  banner: {
    width: 1280,
    height: 440,
    body: `<style>${base}
#card{height:440px}
h1{position:absolute;left:76px;top:96px;font-size:84px;font-weight:700;letter-spacing:-3px;line-height:1}
p{position:absolute;left:80px;top:200px;font-size:29px;line-height:1.35;color:#d9d4f3;width:600px}
.bar{position:absolute;left:78px;top:312px;height:60px;width:470px;border-radius:30px;background:#101218;border:1px solid #ffffff26;box-shadow:0 14px 40px #0009;display:flex;align-items:center;padding:0 9px 0 24px;font-size:20px}
.bar i{margin-left:auto;width:42px;height:42px;border-radius:50%;background:linear-gradient(160deg,#c4b5fd,#7c5cf3);display:grid;place-items:center}
.glow{position:absolute;right:-10px;top:-110px;width:640px;height:640px;border-radius:50%;background:radial-gradient(closest-side,#efe9ff 0,#c4b5fdcc 38%,#8b5cf666 68%,transparent)}
img{position:absolute;right:28px;top:-54px;width:566px}
</style><div id="card"><div class="glow"></div><img src="${at("bob-hello")}">
<h1>Pebble Sky</h1><p>Say it or type it,<br>and your computer does it.</p>
<div class="bar">Reply to Sam that Friday works<i><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#14101f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></i></div></div>`,
  },
  charge: {
    width: 1280,
    height: 548,
    body: `<style>${base}
#card{height:548px;display:flex;justify-content:center;align-items:flex-start;gap:36px;padding:44px 0}
#card img{width:352px;border-radius:22px;box-shadow:0 18px 50px #000a}
#card img:nth-child(2){margin-top:26px}
</style><div id="card"><img src="${at("settings-ask")}"><img src="${at("settings-long")}"><img src="${at("settings-entry")}"></div>`,
  },
};

app.whenReady().then(async () => {
  try {
    for (const [name, { width, height, body }] of Object.entries(pictures)) {
      const window = new BrowserWindow({
        width,
        height,
        frame: false,
        transparent: true,
        webPreferences: { sandbox: true },
      });
      const file = join(app.getPath("temp"), `pebble-sky-${name}.html`);
      fs.writeFileSync(file, `<!doctype html><meta charset="utf-8">${body}`);
      await window.loadFile(file);
      fs.rmSync(file);
      const page = window.webContents.debugger;
      page.attach();
      await page.sendCommand("Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
      await page.sendCommand("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: false,
      });
      const { data } = await page.sendCommand("Page.captureScreenshot");
      fs.writeFileSync(join(output, name + ".png"), data, "base64");
      console.log(name);
      window.destroy();
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
app.on("window-all-closed", () => {});
