const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const mac = require("../scripts/mac-signature");
const { make } = require("../scripts/make-mac-certificate");
const { signing } = require("../scripts/sign-mac");
const { build } = require("../package.json");

const windows = process.platform === "win32";
const certificates = windows
  ? []
  : [mac.makeCertificate(), mac.makeCertificate()];
const [ours, other] = certificates;
const skip = windows;
const folder = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pebble-sky-mac-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const official = { GITHUB_REPOSITORY: "adiG792/pebble-sky" };

test("a certificate is for signing code, and lasts", { skip }, () => {
  const { X509Certificate } = require("node:crypto");
  const crt = new X509Certificate(mac.part(ours, "CERTIFICATE"));
  assert.equal(crt.subject, "CN=Pebble Sky");
  assert.equal(crt.issuer, crt.subject);
  assert.equal(crt.ca, false);
  assert.deepEqual(crt.keyUsage, ["1.3.6.1.5.5.7.3.3"]);
  assert(crt.checkPrivateKey(require("node:crypto").createPrivateKey(ours)));
  assert(new Date(crt.validTo).getFullYear() >= 2048);
  assert.match(mac.fingerprint(ours), /^[0-9a-f]{40}$/);
  assert.notEqual(mac.fingerprint(ours), mac.fingerprint(other));
});

test("a build is signed with the one certificate, or ad hoc", { skip }, () => {
  const pinned = mac.part(ours, "CERTIFICATE");
  const choose = (env, file = pinned) =>
    mac.chooseKey({ ...official, ...env }, file);
  assert.equal(choose({ MAC_SIGNING_KEY: ours }), ours.trim());
  // A pull request, a fork, and trying a build by hand.
  assert.equal(choose({}), null);
  assert.equal(choose({ MAC_SIGNING_KEY: "" }), null);
  const tag = { GITHUB_REF_TYPE: "tag" };
  assert.equal(choose({ ...tag, GITHUB_REPOSITORY: "someone/fork" }), null);
  // Before there is a certificate, a release is what it always was.
  assert.equal(choose(tag, null), null);
  // From then on a release can't lose it unnoticed.
  assert.throws(() => choose(tag), /needs MAC_SIGNING_KEY/);
  assert.throws(
    () => choose({ MAC_SIGNING_KEY: ours }, null),
    /Commit the one/,
  );
  assert.throws(() => choose({ MAC_SIGNING_KEY: other }), /doesn't belong/);
  assert.throws(() => choose({ MAC_SIGNING_KEY: pinned }), /private key/);
});

test("the key is only in a keychain of its own", { skip }, (t) => {
  const file = path.join(folder(t), "a.keychain-db");
  const before = fs.readdirSync(os.tmpdir());
  const calls = [];
  let refuse = 0;
  const exec = (tool, args, options) => {
    calls.push([path.basename(tool), ...args]);
    if (args[0] === "pkcs12") execFileSync(tool, args, { ...options });
    if (args[0] === "import") {
      if (refuse-- > 0) throw Error("Command failed: " + args.join(" "));
      // What macOS gets holds both halves, and opens with the password.
      const text = execFileSync(
        "/usr/bin/openssl",
        ["pkcs12", "-in", args[1], "-nodes", "-passin", "pass:" + args[5]],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      );
      assert(mac.part(text, "PRIVATE KEY"));
      assert.equal(mac.fingerprint(text), mac.fingerprint(ours));
    }
    if (args[0] === "list-keychains" && args.length === 3)
      return '    "/Users/me/Library/Keychains/login.keychain-db"\n';
    return "";
  };
  assert.equal(mac.makeKeychain(ours, file, exec), mac.fingerprint(ours));
  const names = () => calls.map(([, name]) => name);
  assert.deepEqual(names(), [
    "create-keychain",
    "set-keychain-settings",
    "unlock-keychain",
    "pkcs12",
    "import",
    "set-key-partition-list",
    "list-keychains",
    "list-keychains",
  ]);
  // The Mac's own keychains stay on the list.
  assert.deepEqual(calls.at(-1).slice(-2), [
    file,
    "/Users/me/Library/Keychains/login.keychain-db",
  ]);
  // A macOS that doesn't read the older kind gets the newer one.
  refuse = 1;
  mac.makeKeychain(ours, file, exec);
  // If neither works, the password isn't in the message.
  refuse = 2;
  calls.length = 0;
  assert.throws(
    () => mac.makeKeychain(ours, file, exec),
    ({ message }) => {
      const [, , , password] = calls[0];
      assert.equal(password.length, 48);
      assert(!message.includes(password));
      return /Command failed: import/.test(message);
    },
  );
  const left = fs.readdirSync(os.tmpdir()).filter((f) => !before.includes(f));
  assert.deepEqual(
    left.filter((name) => name.startsWith("pebble-sky-key-")),
    [],
  );
});

// Apps that say who they are, and a codesign that compares.
function codesign(apps) {
  return (tool, args) => {
    const app = args.at(-1);
    if (args[0] === "-d") return apps[app] + "\n";
    const wanted = args[2].slice(1);
    const own = apps[app].replace(/^(# )?designated => /, "");
    if (wanted !== own) throw Object.assign(Error("no"), { status: 3 });
    return "";
  };
}
const signedBy = (id) => "designated => " + mac.expected(id);

test("a release that macOS would take for another app fails", () => {
  const [a, b] = ["a".repeat(40), "b".repeat(40)];
  const exec = codesign({
    now: signedBy(a),
    before: signedBy(a),
    another: signedBy(b),
    adHoc: '# designated => cdhash H"01"',
    apple: 'designated => anchor apple generic and identifier "x"',
  });
  const check = (app, old, id = a, pinned = "") =>
    mac.check(app, old, { exec, pinned, env: { MAC_SIGNING_IDENTITY: id } });
  assert.match(check("now"), /Signed with the certificate/);
  assert.match(check("now", "before"), /Permissions stay/);
  assert.match(check("now", "adHoc"), /once more/);
  assert.throws(() => check("now", "another"), /forget every permission/);
  assert.throws(() => check("adHoc"), /doesn't carry/);
  assert.throws(() => check("another"), /doesn't carry/);
  // Only a certificate that names the one before may take its place.
  const note = `SHA-1 ${a}\nReplaces ${b}\n`;
  assert.match(check("now", "another", a, note), /on purpose/);
  assert.throws(() => check("now", "another", a, `Replaces ${a}\n`), /forget/);
  // Without the key it's the build that forks and pull requests get.
  assert.match(check("adHoc", "before", ""), /ad hoc/);
  assert.throws(() => check("apple", undefined, ""), /unknown certificate/);
  // Anything else that codesign says isn't a no.
  assert.throws(
    () =>
      mac.satisfies("x", "y", () => {
        throw Object.assign(Error("damaged"), { status: 1 });
      }),
    /damaged/,
  );
});

test("signing changes only who signs", () => {
  const options = {
    app: "Pebble Sky.app",
    identity: "-",
    optionsForFile: () => ({ entitlements: "a.plist", hardenedRuntime: false }),
  };
  assert.equal(signing(options, undefined), options);
  const ours = signing(options, "ab12");
  assert.equal(ours.identity, "ab12");
  assert.equal(ours.app, options.app);
  assert.deepEqual(ours.optionsForFile("x"), {
    entitlements: "a.plist",
    hardenedRuntime: false,
    timestamp: "none",
  });
  assert.equal(build.mac.identity, "-");
  assert(fs.existsSync(path.join(__dirname, "..", build.mac.sign)));
});

test(
  "making the certificate asks first and keeps the key quiet",
  { skip },
  (t) => {
    const dir = folder(t);
    const file = path.join(dir, "mac-certificate.crt");
    const said = [];
    const calls = [];
    let secrets = [];
    const tools = {
      file,
      say: (text) => said.push(text),
      certificate: () => ours,
      exec(tool, args, input) {
        calls.push({ tool, args, input });
        if (args[1] === "list") return JSON.stringify(secrets);
        if (tool === "openssl") fs.writeFileSync(args.at(-1), "locked");
        return "";
      },
    };
    assert.equal(make([], tools), null);
    assert.equal(calls.length, 1);
    assert.match(said[0], /Nothing was made/);
    assert(!fs.existsSync(file));

    const id = make(["--yes", "--keep", dir], tools);
    assert.equal(id, mac.fingerprint(ours));
    const set = calls.at(-1);
    assert.deepEqual(set.args, [
      "secret",
      "set",
      "MAC_SIGNING_KEY",
      "--repo",
      "adiG792/pebble-sky",
    ]);
    assert.equal(set.input, ours);
    // The public file fits the key, and the key is nowhere else.
    const written = fs.readFileSync(file, "utf8");
    assert.equal(mac.fingerprint(written), id);
    assert.equal(
      mac.chooseKey({ MAC_SIGNING_KEY: ours }, written),
      ours.trim(),
    );
    assert.deepEqual(fs.readdirSync(dir).sort(), [
      "mac-certificate.crt",
      "pebble-sky-mac-signing.p12",
    ]);
    for (const text of [
      written,
      ...said,
      JSON.stringify(calls.map((c) => c.args)),
    ])
      assert.doesNotMatch(text, /PRIVATE KEY/);

    // A second one would make everybody allow Pebble Sky again.
    assert.throws(() => make(["--yes"], tools), /--replace/);
    fs.rmSync(file);
    secrets = [{ name: "MAC_SIGNING_KEY" }];
    assert.throws(() => make(["--yes"], tools), /--replace/);
    fs.writeFileSync(file, written);
    const next = make(["--yes", "--replace"], {
      ...tools,
      certificate: () => other,
    });
    assert.match(
      fs.readFileSync(file, "utf8"),
      new RegExp("^Replaces " + id, "m"),
    );
    assert.notEqual(next, id);
    assert.throws(() => make(["--force"], tools), /Unknown option/);
  },
);

test("a key can't get into the repository or the app by accident", () => {
  const read = (name) =>
    fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  for (const kind of ["*.pem", "*.p12", "*.key"])
    assert(read(".gitignore").split(/\r?\n/).includes(kind));
  if (fs.existsSync(mac.publicFile))
    assert.doesNotMatch(fs.readFileSync(mac.publicFile, "utf8"), /PRIVATE KEY/);
  // Only one step sees the key, and none that runs other people's programs.
  const release = read(".github/workflows/release.yml");
  assert.equal(release.match(/secrets\./g).length, 1);
  assert.match(
    release,
    /run: node scripts\/mac-signature\.js keychain\r?\n\s+env:\r?\n\s+MAC_SIGNING_KEY: \$\{\{ secrets\.MAC_SIGNING_KEY \}\}/,
  );
  assert.doesNotMatch(read(".github/workflows/ci.yml"), /secrets\./);
});
