const { execFile } = require("node:child_process");
const fs = require("node:fs");
const { accessSync, constants } = fs;
const path = require("node:path");
function available(file) {
  return (process.env.PATH || "").split(path.delimiter).some((dir) => {
    if (!dir) return false;
    try {
      accessSync(path.join(dir, file), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}
function permissions(
  platform,
  system,
  hypr,
  env = process.env,
  has = available,
  gnome = false,
) {
  if (platform === "darwin") {
    const mic = system.getMediaAccessStatus("microphone");
    return {
      input: system.isTrustedAccessibilityClient(false) ? "ready" : "allow",
      screen:
        system.getMediaAccessStatus("screen") === "granted" ? "ready" : "allow",
      mic:
        mic === "granted"
          ? "ready"
          : mic === "denied"
            ? "settings"
            : mic === "restricted"
              ? "restricted"
              : "allow",
      detail: "Allow Accessibility to click and type.",
    };
  }
  if (platform === "win32")
    return {
      input: "ready",
      screen: "test",
      // Windows never asks. Its switch in Settings is on until somebody, or
      // whoever manages the computer, turns it off.
      mic:
        { denied: "settings", restricted: "restricted" }[
          system.getMediaAccessStatus("microphone")
        ] ?? "test",
      detail: "Standard apps only. Windows protects elevated windows.",
    };
  if (gnome) {
    const python = has("python3");
    return {
      input: python ? "test" : "help",
      screen: python ? "test" : "help",
      mic: "test",
      detail: python
        ? "Choose a display and turn on “Allow Remote Interaction”."
        : "Install python3 and recheck.",
      screenDetail: "Uses the same GNOME permission as desktop control.",
    };
  }
  const missing = (hypr ? ["hyprctl", "wtype", "wlrctl"] : ["xdotool"]).filter(
    (bin) => !has(bin),
  );
  const unsupported = env.WAYLAND_DISPLAY && !hypr;
  return {
    input: unsupported || missing.length ? "help" : "ready",
    screen: hypr && !has("grim") ? "help" : "test",
    mic: "test",
    detail: unsupported
      ? "Use GNOME, Hyprland or an X11 session."
      : missing.length
        ? "Install " + missing.join(", ") + " and recheck."
        : hypr
          ? "Hyprland tools found. Use one display."
          : "X11 input via xdotool.",
    screenDetail:
      hypr && !has("grim") ? "Install grim to capture your display." : null,
  };
}
// macOS shows the native prompt once per app identity. After a denial
// only the user can change the switch in Privacy & Security.
async function requestMicrophone(system, openSettings) {
  const status = system.getMediaAccessStatus("microphone");
  if (status === "granted") return;
  if (status === "restricted")
    throw Error("Microphone access is restricted by this Mac’s policy.");
  if (status !== "denied" && (await system.askForMediaAccess("microphone")))
    return;
  if (status === "denied" && openSettings) await openSettings();
  throw Error(
    "Turn on Pebble in System Settings → Privacy & Security → Microphone. Then quit and reopen Pebble.",
  );
}
// Whether Chromium can leave out everything this computer plays, also other apps.
function hearsPlayback(platform, version = process.getSystemVersion?.() ?? "") {
  const [major, minor = 0, build = 0] = version.split(".").map(Number);
  if (platform === "darwin") return major > 14 || (major === 14 && minor >= 2);
  return platform === "win32" && major >= 10 && build >= 22000;
}
// macOS ties a permission to an app's ID and its signature. If a version with
// another signature was allowed before, System Settings shows Pebble switched
// on, but macOS still refuses this one. Such an old entry has to go first.
const lists = {
  input: "Accessibility",
  screen: "ScreenCapture",
  mic: "Microphone",
  sound: "AudioCapture",
};
class OldAccess {
  constructor(bundle, file, { run = execFile, disk = fs } = {}) {
    Object.assign(this, { bundle, file, run, disk });
  }
  // Only when this signature starts for the first time. Nobody can have allowed
  // it yet, so whatever is there belongs to another one. Later it could be a
  // fresh permission: macOS tells a running app about the screen only after a
  // restart.
  async clear(state) {
    try {
      const signature = await this.signature();
      if (!signature) return [];
      const seen = this.seen();
      if (seen.includes(signature)) return [];
      // First, so that it never happens twice. No note, no reset.
      this.disk.writeFileSync(
        this.file,
        JSON.stringify([...seen, signature].slice(-20)),
        { mode: 0o600 },
      );
      const off = [
        state.input !== "ready" && "input",
        state.screen !== "ready" && "screen",
        state.mic === "settings" && "mic",
      ].filter(Boolean);
      // Nothing tells whether Pebble may hear what the Mac plays. If the rest
      // still counts, so does that.
      if (off.length) off.push("sound");
      return await this.reset(off);
    } catch {
      return [];
    }
  }
  async reset(kinds) {
    const id = this.id();
    // Without an ID, tccutil would reset every app on the Mac.
    if (!id?.includes(".")) return [];
    const done = await Promise.all(
      kinds.map((kind) => this.tool("tccutil", ["reset", lists[kind], id])),
    );
    return kinds.filter((_, i) => done[i] !== null);
  }
  id() {
    try {
      return /<key>CFBundleIdentifier<\/key>\s*<string>([\w.-]+)<\/string>/.exec(
        this.disk.readFileSync(
          path.join(this.bundle, "Contents/Info.plist"),
          "utf8",
        ),
      )?.[1];
    } catch {
      return null;
    }
  }
  // What macOS compares the next version with. For an ad hoc signature that is
  // this very build, and otherwise the certificate.
  async signature() {
    const text = await this.tool("codesign", ["-d", "-r-", this.bundle]);
    return /designated => (.+)/.exec(text ?? "")?.[1].trim() ?? null;
  }
  seen() {
    try {
      const list = JSON.parse(this.disk.readFileSync(this.file, "utf8"));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }
  tool(name, args) {
    return new Promise((resolve) =>
      this.run("/usr/bin/" + name, args, { timeout: 5000 }, (error, out, err) =>
        resolve(error ? null : `${out ?? ""}\n${err ?? ""}`),
      ),
    );
  }
}
module.exports = { permissions, requestMicrophone, hearsPlayback, OldAccess };
