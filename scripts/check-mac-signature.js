// Builds two versions of the Mac app and asks macOS whether the second is the
// same app as the first. If it isn't, everybody has to allow the microphone, the
// screen and clicking again after an update. Uses throwaway certificates.
// Needs a Mac:  node scripts/check-mac-signature.js
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const mac = require("./mac-signature");
const { build } = require("../package.json");

// The real settings without the speech and AI programs, which take long to
// build. electron-builder signs them like the rest.
function settings(output, version) {
  return {
    ...build,
    afterPack: undefined,
    directories: { output },
    extraMetadata: { version },
    mac: { ...build.mac, extraResources: [], target: "dir" },
  };
}
function buildApp(folder, version, env) {
  const output = path.join(folder, version);
  const config = path.join(folder, version + ".json");
  fs.writeFileSync(config, JSON.stringify(settings(output, version)));
  execFileSync(
    process.execPath,
    [
      require.resolve("electron-builder/cli.js"),
      ...["--mac", "dir", "--config", config, "--publish", "never"],
    ],
    {
      cwd: path.join(__dirname, ".."),
      stdio: "inherit",
      env: {
        ...process.env,
        CSC_IDENTITY_AUTO_DISCOVERY: "false",
        // Otherwise a pull request's app isn't signed. There is no secret here.
        CSC_FOR_PULL_REQUEST: "true",
        ...env,
      },
    },
  );
  const [name] = fs.readdirSync(output).filter((file) => /^mac/.test(file));
  return path.join(output, name, build.productName ?? "Pebble Sky") + ".app";
}
function main() {
  const folder = fs.mkdtempSync(path.join(tmpdir(), "pebble-sky-signature-"));
  const files = ["one", "two"].map((n) =>
    path.join(folder, n + ".keychain-db"),
  );
  const codesign = (...args) =>
    execFileSync("/usr/bin/codesign", args, { stdio: "pipe" });
  try {
    const [ours, other] = files.map((file) =>
      mac.makeKeychain(mac.makeCertificate(), file),
    );
    const env = { MAC_SIGNING_IDENTITY: ours };
    const first = buildApp(folder, "9.0.1", env);
    const second = buildApp(folder, "9.0.2", env);
    for (const app of [first, second])
      codesign("--verify", "--deep", "--strict", app);
    const [before, after] = [first, second].map((app) => mac.requirement(app));
    console.log(before);
    assert.equal(after, before, "both versions say the same about themselves");
    assert(!mac.isAdHoc(before), "it isn't tied to one build");
    assert(mac.satisfies(second, before), "the update is the same app");
    assert(mac.satisfies(first, after), "and so is the version before");
    for (const app of [first, second])
      assert(mac.satisfies(app, mac.expected(ours)));
    mac.check(second, first, { env, pinned: "" });
    // Nobody else's app may use what Pebble Sky was allowed. The name alone
    // isn't enough, and neither is another certificate.
    for (const identity of [other, "-"]) {
      codesign("--force", "--sign", identity, "--timestamp=none", second);
      codesign("--verify", second);
      assert(!mac.satisfies(second, before), identity + " passes for ours");
      assert.throws(() => mac.check(second, first, { env, pinned: "" }));
    }
    assert(mac.isAdHoc(mac.requirement(second)));
    console.log("An update is the same app to macOS, and nobody else's is.");
  } finally {
    for (const file of files) mac.removeKeychain(file);
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
module.exports = { settings, buildApp };
if (require.main === module) main();
