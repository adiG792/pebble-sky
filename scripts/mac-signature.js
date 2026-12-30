// macOS ties what somebody allows an app to the app's signature. Every release
// is signed with the same certificate, so a permission stays after an update.
// An ad hoc signature stands for one build only, and the next is another app.
//
//   node scripts/mac-signature.js keychain            before a build
//   node scripts/mac-signature.js check APP [OLD_APP] after it
//   node scripts/mac-signature.js remove              at the end
//
// The certificate is self-made. Apple doesn't know it, so macOS still warns
// about a downloaded app. scripts/make-mac-certificate.js makes it.
const { execFileSync } = require("node:child_process");
const { randomBytes, X509Certificate } = require("node:crypto");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { build, repository } = require("../package.json");

// The public half. Everybody may see it, and it can't sign anything.
const publicFile = path.join(__dirname, "../packaging/mac-certificate.crt");
const keychainFile = (env = process.env) =>
  path.join(env.RUNNER_TEMP || tmpdir(), "pebble-sky-signing.keychain-db");
const openssl = "/usr/bin/openssl";

const run = (file, args, options) =>
  execFileSync(file, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
const part = (pem, kind) =>
  new RegExp(`-----BEGIN ${kind}-----[^-]+-----END ${kind}-----`).exec(
    pem,
  )?.[0];
// The name that codesign and a requirement use for a certificate.
const fingerprint = (pem) =>
  new X509Certificate(part(pem, "CERTIFICATE") ?? "").fingerprint
    .replaceAll(":", "")
    .toLowerCase();
const read = (file) =>
  fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;

// Does this build have to carry the certificate? Forks and pull requests don't
// have the key. They build as before, with an ad hoc signature.
function chooseKey(env = process.env, pinned = read(publicFile)) {
  const key = env.MAC_SIGNING_KEY?.trim();
  if (key) {
    if (!pinned)
      throw Error(
        "There is a key, but no packaging/mac-certificate.crt. Commit the one that scripts/make-mac-certificate.js wrote.",
      );
    if (!part(key, "PRIVATE KEY") || !part(key, "CERTIFICATE"))
      throw Error("MAC_SIGNING_KEY needs the private key and its certificate.");
    if (fingerprint(key) !== fingerprint(pinned))
      throw Error(
        "MAC_SIGNING_KEY doesn't belong to packaging/mac-certificate.crt. With another certificate everybody has to allow Pebble Sky again.",
      );
    return key;
  }
  const own = repository.url.includes(`/${env.GITHUB_REPOSITORY}.git`);
  if (pinned && own && env.GITHUB_REF_TYPE === "tag")
    throw Error(
      "A release needs MAC_SIGNING_KEY. Without it everybody has to allow Pebble Sky again.",
    );
  return null;
}

// A keychain for this build only. codesign finds a certificate only in one that
// is on the list of keychains.
function makeKeychain(key, file = keychainFile(), exec = run) {
  const security = (...args) => exec("/usr/bin/security", args);
  const folder = fs.mkdtempSync(path.join(tmpdir(), "pebble-sky-key-"));
  try {
    const password = randomBytes(24).toString("hex");
    const pem = path.join(folder, "key.pem");
    const bundle = path.join(folder, "key.p12");
    fs.writeFileSync(pem, key + "\n", { mode: 0o600 });
    fs.rmSync(file, { force: true });
    security("create-keychain", "-p", password, file);
    security("set-keychain-settings", "-t", "7200", file);
    security("unlock-keychain", "-p", password, file);
    // macOS doesn't read what a new openssl writes by default. The second one
    // is for a macOS that stops reading the old kind.
    const kinds = [
      ["PBE-SHA1-3DES", "sha1"],
      ["AES-256-CBC", "sha256"],
    ];
    for (const [i, [cipher, mac]] of kinds.entries())
      try {
        exec(
          openssl,
          [
            ...["pkcs12", "-export", "-name", "Pebble Sky"],
            ...["-in", pem, "-inkey", pem, "-out", bundle],
            ...["-keypbe", cipher, "-certpbe", cipher, "-macalg", mac],
            ...["-passout", "env:PEBBLE_SKY_P12"],
          ],
          { env: { ...process.env, PEBBLE_SKY_P12: password } },
        );
        security(
          ...["import", bundle, "-k", file, "-P", password],
          ...["-T", "/usr/bin/codesign"],
        );
        break;
      } catch (error) {
        if (i === kinds.length - 1) throw hide(error, password);
      }
    // Otherwise macOS opens a window and asks whether codesign may use the key.
    security(
      ...["set-key-partition-list", "-S", "apple-tool:,apple:,codesign:"],
      ...["-s", "-k", password, file],
    );
    const others = security("list-keychains", "-d", "user")
      .split("\n")
      .map((line) => line.trim().replace(/^"|"$/g, ""))
      .filter((line) => line && line !== file);
    security("list-keychains", "-d", "user", "-s", file, ...others);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return fingerprint(key);
}
// A failed command names its arguments, and one of them is the password.
const hide = (error, secret) =>
  Error(String(error.message).replaceAll(secret, "…"));
function removeKeychain(file = keychainFile(), exec = run) {
  if (!fs.existsSync(file)) return;
  exec("/usr/bin/security", ["delete-keychain", file]);
}

// What the next version of an app has to fulfil, as the app itself says it.
function requirement(app, exec = run) {
  const text = exec("/usr/bin/codesign", ["-d", "-r-", app]);
  const found = /designated => (.+)/.exec(text)?.[1].trim();
  if (!found) throw Error(app + " doesn't say how to recognise it.");
  return found;
}
const isAdHoc = (text) => /\bcdhash\b/.test(text);
function satisfies(app, text, exec = run) {
  try {
    exec("/usr/bin/codesign", ["--verify", "-R", "=" + text, app]);
    return true;
  } catch (error) {
    // 3 means that the app is fine, but isn't the one that was asked for.
    if (error.status === 3) return false;
    throw error;
  }
}
const expected = (certificate) =>
  `identifier "${build.appId}" and certificate leaf = H"${certificate}"`;

function check(app, old, options = {}) {
  const { exec = run, pinned = read(publicFile), env = process.env } = options;
  const now = requirement(app, exec);
  const signed = env.MAC_SIGNING_IDENTITY;
  if (!signed) {
    if (!isAdHoc(now))
      throw Error("Signed with an unknown certificate: " + now);
    return "Signed ad hoc. macOS will ask for every permission again after this build is installed.";
  }
  if (isAdHoc(now) || !satisfies(app, expected(signed), exec))
    throw Error("The app doesn't carry the certificate. It says: " + now);
  if (!old) return "Signed with the certificate: " + now;
  const before = requirement(old, exec);
  if (isAdHoc(before))
    return "The release before was signed ad hoc, so everybody allows Pebble Sky once more. Say so in the release notes.";
  if (satisfies(app, before, exec))
    return "macOS takes this for the same app as the release before. Permissions stay.";
  // Only if the key was lost. The file then names the certificate before it.
  const replaced = /^Replaces ([0-9a-f]{40})$/m.exec(pinned ?? "")?.[1];
  if (replaced && before.toLowerCase().includes(replaced))
    return "The certificate was replaced on purpose, so everybody allows Pebble Sky once more. Say so in the release notes.";
  throw Error(
    "macOS would take this for another app than the release before, and forget every permission. Before: " +
      before +
      ". Now: " +
      now,
  );
}

// A key and its certificate, as one text. For codesign it must say what it's for.
function makeCertificate(exec = run) {
  const folder = fs.mkdtempSync(path.join(tmpdir(), "pebble-sky-key-"));
  try {
    const file = (name) => path.join(folder, name);
    fs.writeFileSync(
      file("config"),
      `[req]
distinguished_name = name
x509_extensions = usage
prompt = no
[name]
CN = Pebble Sky
[usage]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
`,
    );
    // About 22 years. An installed app keeps working after that.
    exec(openssl, [
      ...["req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes"],
      ...["-days", "8000", "-config", file("config")],
      ...["-keyout", file("key"), "-out", file("crt")],
    ]);
    return ["key", "crt"]
      .map((name) => fs.readFileSync(file(name), "utf8"))
      .join("");
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

module.exports = {
  chooseKey,
  makeKeychain,
  removeKeychain,
  requirement,
  isAdHoc,
  satisfies,
  expected,
  check,
  makeCertificate,
  fingerprint,
  part,
  publicFile,
  keychainFile,
};

if (require.main === module) {
  const [action, ...args] = process.argv.slice(2);
  try {
    if (action === "keychain") {
      const key = chooseKey();
      if (key) {
        const identity = makeKeychain(key);
        if (process.env.GITHUB_ENV)
          fs.appendFileSync(
            process.env.GITHUB_ENV,
            `MAC_SIGNING_IDENTITY=${identity}\n`,
          );
        console.log("This build is signed with the certificate " + identity);
      } else
        console.log(
          "::notice::No signing key here, so the Mac app is signed ad hoc.",
        );
    } else if (action === "check" && args[0]) console.log(check(...args));
    else if (action === "remove") removeKeychain();
    else throw Error("Say keychain, check APP [OLD_APP] or remove.");
  } catch (error) {
    console.error(
      (process.env.GITHUB_ACTIONS ? "::error::" : "") + error.message,
    );
    process.exitCode = 1;
  }
}
