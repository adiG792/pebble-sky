const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const script = path.join(__dirname, "../install.sh");
const windows = process.platform === "win32";

// Runs the real script with stand-ins for the tools of a Mac. curl serves a
// folder, and the “zip” is only a text file that ditto turns into an app.
function mac(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-sky-install-"));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const bin = path.join(root, "bin"),
    files = path.join(root, "files"),
    apps = path.join(root, "Applications");
  for (const folder of [bin, files, apps]) fs.mkdirSync(folder);
  const tool = (name, body) =>
    fs.writeFileSync(path.join(bin, name), "#!/bin/sh\n" + body + "\n", {
      mode: 0o755,
    });
  const { arch = "arm64", system = "Darwin", macos = "15.6" } = options;
  tool("uname", `[ "$1" = -s ] && echo ${system} || echo ${arch}`);
  tool("sw_vers", "echo " + macos);
  tool("sysctl", "echo " + (options.rosetta ? 1 : 0));
  tool("pgrep", "exit " + (options.running ? 0 : 1));
  tool("codesign", "exit " + (options.damaged ? 1 : 0));
  tool(
    "ditto",
    'mkdir -p "$4/Pebble Sky.app" && cp "$3" "$4/Pebble Sky.app/new"',
  );
  tool("open", 'echo "opened $1"');
  tool(
    "shasum",
    `exec "${process.execPath}" -e 'const f=process.argv.at(-1);console.log(require("crypto").createHash("sha256").update(require("fs").readFileSync(f)).digest("hex")+"  "+f)' "$3"`,
  );
  tool(
    "curl",
    `out= url= head=
while [ $# -gt 0 ]; do case "$1" in
  -o) out=$2; shift;; -w) shift;; -*I*) head=1;; -*) ;; *) url=$1;;
esac; shift; done
if [ -n "$head" ]; then printf %s "\${url%latest}tag/v1.2.3"; exit 0; fi
cp "${files}/\${url##*/}" "$out" 2>/dev/null || exit 22`,
  );
  const names = ["arm64", "x64"].map((a) => `Pebble-Sky-1.2.3-mac-${a}.zip`);
  const sums = names.map((name) => {
    fs.writeFileSync(path.join(files, name), name);
    return createHash("sha256").update(name).digest("hex") + "  " + name;
  });
  fs.writeFileSync(path.join(files, "SHA256SUMS.txt"), sums.join("\n") + "\n");
  const app = path.join(apps, "Pebble Sky.app");
  return {
    files,
    app,
    run(...args) {
      const { status, stdout, stderr } = spawnSync(
        "sh",
        ["-s", "--", "--folder", apps, ...args],
        {
          input: options.script ?? fs.readFileSync(script, "utf8"),
          encoding: "utf8",
          timeout: 20000,
          // A Mac's own terminal uses UTF-8, and its sh reads names differently then.
          env: {
            PATH: bin + ":" + process.env.PATH,
            HOME: root,
            TMPDIR: root,
            LC_ALL: "en_US.UTF-8",
          },
        },
      );
      return { status, text: stdout + stderr };
    },
    // Nothing of a download stays behind.
    leftovers: () => fs.readdirSync(root).filter((name) => /^tmp/.test(name)),
  };
}
const got = (computer) =>
  fs.readFileSync(path.join(computer.app, "new"), "utf8");

test("one line installs the right app and opens it", { skip: windows }, (t) => {
  for (const [options, file] of [
    [{}, "arm64"],
    [{ arch: "x86_64" }, "x64"],
    [{ arch: "x86_64", rosetta: true }, "arm64"],
  ]) {
    const computer = mac(t, options);
    const { status, text } = computer.run();
    assert.equal(status, 0, text);
    assert.equal(got(computer), `Pebble-Sky-1.2.3-mac-${file}.zip`);
    assert.match(text, /Pebble Sky 1\.2\.3 is in /);
    assert.match(text, /^opened .*Pebble Sky\.app$/m);
    assert.deepEqual(computer.leftovers(), []);
  }
  const quiet = mac(t).run("--no-open", "--version", "v1.2.3");
  assert.equal(quiet.status, 0);
  assert.doesNotMatch(quiet.text, /opened/);
});

test(
  "an update replaces the app, and a failed one leaves it alone",
  { skip: windows },
  (t) => {
    const old = (computer) => {
      fs.mkdirSync(computer.app);
      fs.writeFileSync(path.join(computer.app, "old"), "");
      return computer;
    };
    const fine = old(mac(t));
    assert.equal(fine.run().status, 0);
    assert.deepEqual(fs.readdirSync(fine.app), ["new"]);

    const changed = old(mac(t));
    const file = path.join(changed.files, "Pebble-Sky-1.2.3-mac-arm64.zip");
    fs.appendFileSync(file, "x");
    const unlisted = old(mac(t));
    fs.writeFileSync(path.join(unlisted.files, "SHA256SUMS.txt"), "");
    const offline = old(mac(t));
    fs.rmSync(path.join(offline.files, "Pebble-Sky-1.2.3-mac-arm64.zip"));
    for (const [computer, reason] of [
      [changed, /doesn't match its checksum/],
      [unlisted, /doesn't match its checksum/],
      [offline, /download didn't work/],
      [old(mac(t, { damaged: true })), /is damaged/],
      [old(mac(t, { running: true })), /is open\. Quit it/],
      [old(mac(t, { macos: "12.7" })), /needs macOS 13/],
      [old(mac(t, { system: "Linux" })), /This is for a Mac/],
    ]) {
      const { status, text } = computer.run();
      assert.equal(status, 1);
      assert.match(text, reason);
      assert.doesNotMatch(text, /opened/);
      assert.deepEqual(fs.readdirSync(computer.app), ["old"]);
      assert.deepEqual(computer.leftovers(), []);
    }
  },
);

// The sh of a Mac takes the first bytes of a character such as … as part of the
// name in front of it, so such a name needs its braces.
test("no name in the script runs into a character such as …", () => {
  assert.doesNotMatch(
    fs.readFileSync(script, "utf8"),
    /\$[A-Za-z_]\w*[^\x00-\x7f]/,
  );
});

test("half a download of the script does nothing", { skip: windows }, (t) => {
  const whole = fs.readFileSync(script, "utf8");
  for (const part of [0.3, 0.6, 0.9]) {
    const computer = mac(t, { script: whole.slice(0, whole.length * part) });
    computer.run();
    assert.equal(fs.existsSync(computer.app), false);
  }
  const lines = whole.trimEnd().split("\n");
  assert.equal(lines.at(-1), 'main "$@"');
});

// The two scripts and the README have to name files that a release really has.
test("the installers name the files that a release has", () => {
  const { build } = require("../package.json");
  const named = (template, os, arch, ext) =>
    template
      .replace("${os}", os)
      .replace("${arch}", arch)
      .replace("${ext}", ext)
      .replace("${version}", "$version");
  const shell = fs.readFileSync(script, "utf8");
  assert(shell.includes(named(build.artifactName, "mac", "$arch", "zip")));
  const power = fs.readFileSync(path.join(__dirname, "../install.ps1"), "utf8");
  assert(power.includes(named(build.nsis.artifactName, "win", "x64", "exe")));
  // Windows PowerShell reads a script without a mark as an old code page.
  assert.doesNotMatch(power, /[^\x00-\x7f]/);
});
