// Makes the certificate that every Mac release is signed with. Once is enough:
// with another one, everybody has to allow Pebble Sky again.
//
//   node scripts/make-mac-certificate.js              shows what it would do
//   node scripts/make-mac-certificate.js --yes        does it
//   … --keep FOLDER   also keeps a copy of the key there, locked with a password
//   … --replace       makes a new one although there is one
//
// Needs openssl and the gh command, signed in with access to the repository. The
// key goes straight to GitHub, as the secret MAC_SIGNING_KEY. GitHub never shows
// it again. It isn't printed, and it isn't left on this computer.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const mac = require("./mac-signature");
const { repository } = require("../package.json");

const secret = "MAC_SIGNING_KEY";
const repo = /github\.com\/(.+?)\.git$/.exec(repository.url)[1];

function options(args) {
  const chosen = { yes: false, replace: false, keep: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--yes") chosen.yes = true;
    else if (args[i] === "--replace") chosen.replace = true;
    else if (args[i] === "--keep" && args[i + 1]) chosen.keep = args[++i];
    else throw Error("Unknown option " + args[i]);
  }
  return chosen;
}
function command(file, args, input) {
  const { status, stdout, stderr, error } = spawnSync(file, args, {
    encoding: "utf8",
    input,
    // openssl asks for the password of the copy itself.
    stdio: input === null ? "inherit" : "pipe",
  });
  if (error || status !== 0)
    throw Error(`${file} ${args[0]} didn't work. ${error?.message ?? stderr}`);
  return stdout;
}
function make(args, tools = {}) {
  const {
    exec = command,
    say = console.log,
    file = mac.publicFile,
    certificate = mac.makeCertificate,
  } = tools;
  const { yes, replace, keep } = options(args);
  // It fails here, before anything is made, if gh may not see the secrets.
  const there = JSON.parse(
    exec("gh", ["secret", "list", "--repo", repo, "--json", "name"], ""),
  ).some(({ name }) => name === secret);
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  if ((there || old) && !replace)
    throw Error(
      "There is a certificate already. Another one means that everybody has to allow Pebble Sky again. If the key is lost, use --replace.",
    );
  if (keep && !fs.statSync(keep, { throwIfNoEntry: false })?.isDirectory())
    throw Error(keep + " isn't a folder.");
  const copy = keep && path.join(keep, "pebble-sky-mac-signing.p12");
  if (copy && fs.existsSync(copy)) throw Error(copy + " is there already.");
  if (!yes) {
    say(
      [
        `This would make a new key and certificate named “Pebble Sky”, and`,
        `- save the key as the secret ${secret} of ${repo}`,
        ...(copy ? [`- keep a copy with a password in ${copy}`] : []),
        `- write the public certificate to ${file}, for you to commit`,
        "Nothing was made. Add --yes to do it.",
      ].join("\n"),
    );
    return null;
  }
  const pem = certificate();
  if (copy) {
    // The key goes through a file only you can read, for as long as openssl runs.
    const plain = copy + ".tmp";
    try {
      fs.writeFileSync(plain, pem, { mode: 0o600, flag: "wx" });
      exec(
        "openssl",
        [
          ...["pkcs12", "-export", "-name", "Pebble Sky"],
          ...["-in", plain, "-inkey", plain, "-out", copy],
        ],
        null,
      );
      fs.chmodSync(copy, 0o600);
    } finally {
      fs.rmSync(plain, { force: true });
    }
  }
  // As input, because other programs can see the arguments of a command.
  exec("gh", ["secret", "set", secret, "--repo", repo], pem);
  const id = mac.fingerprint(pem);
  fs.writeFileSync(
    file,
    `Pebble Sky for Mac is signed with this certificate. It holds no secret.
SHA-1 ${id}
${old ? `Replaces ${mac.fingerprint(old)}\n` : ""}${mac.part(pem, "CERTIFICATE")}
`,
  );
  say(
    `Done. The certificate is ${id}.\nCommit ${path.relative(process.cwd(), file)} before the next release.`,
  );
  return id;
}
module.exports = { make };
if (require.main === module)
  try {
    make(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
