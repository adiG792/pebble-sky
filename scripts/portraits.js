// Draws Bob for the README from the same model and moves as in the app.
//   node scripts/start.js scripts/portraits.js FOLDER
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const { join } = require("node:path");

const output = process.argv.at(-1);
fs.mkdirSync(output, { recursive: true });
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-unsafe-swiftshader");

// A move of Bob's, the moment in it, and which way he looks.
const poses = {
  hello: ["needs_attention", 0.62, 0.12],
  happy: ["done", 0.9, -0.1],
  listening: ["listening", 1.4, -0.2],
  working: ["working", 0.36, 0.3],
  idle: ["idle", 2.2, 0],
};
const size = 900;

app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({
      width: size,
      height: size,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false },
    });
    await window.loadFile(join(__dirname, "../app/bob/bob.html"));
    const shots = await window.webContents.executeJavaScript(`(async () => {
      const [{ createStage, loadCharacter }, { BoneMap }, { MASCOT_ANIMS }, { Poser }] =
        await Promise.all(["scene", "boneMap", "mascot", "pose"].map((name) => import("./" + name + ".mjs")));
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;inset:0;width:${size}px;height:${size}px";
      document.body.replaceChildren(canvas);
      const { renderer, scene, camera } = createStage(canvas);
      renderer.setPixelRatio(1);
      renderer.setSize(${size}, ${size}, false);
      camera.aspect = 1;
      camera.position.set(0, 1.0, 5.1);
      camera.lookAt(0, 0.98, 0);
      camera.updateProjectionMatrix();
      const { root } = await loadCharacter("./mascot.glb");
      scene.add(root);
      const poser = new Poser(root, new BoneMap(root));
      const shots = {};
      for (const [name, [move, t, turn]] of Object.entries(${JSON.stringify(poses)})) {
        poser.apply(MASCOT_ANIMS[move](t, {}));
        root.rotation.y = turn;
        renderer.render(scene, camera);
        shots[name] = canvas.toDataURL("image/png").split(",")[1];
      }
      return shots;
    })()`);
    for (const [name, data] of Object.entries(shots)) {
      fs.writeFileSync(join(output, `bob-${name}.png`), data, "base64");
      console.log(name);
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
