const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { join } = require("node:path");

const bob = join(__dirname, "../app/bob");
const three = join(__dirname, "../node_modules/three");

// electron-builder leaves out every folder called "examples" in node_modules,
// so Bob carries the loaders he needs. They have to match the installed three.
test("Bob brings his own copies of the three.js loaders", () => {
  const html = fs.readFileSync(join(bob, "bob.html"), "utf8");
  assert.doesNotMatch(html, /examples/);
  const copies = fs
    .readdirSync(join(bob, "three"), { recursive: true })
    .map(String)
    .filter((name) => name.endsWith(".js"));
  assert.equal(copies.length, 4);
  for (const name of copies) {
    const copy = fs.readFileSync(join(bob, "three", name), "utf8");
    const real = join(three, "examples/jsm", name);
    assert.equal(copy, fs.readFileSync(real, "utf8"), name);
    for (const [, from] of copy.matchAll(/from '(\.[^']+)'/g))
      assert.ok(fs.existsSync(join(bob, "three", name, "..", from)), from);
  }
});

test("a Mac that blocks the home network says where to allow it", () => {
  const { unreachable, away } = require("../app/pebble-brain");
  const blocked = { cause: { code: "EHOSTUNREACH" } };
  assert.match(unreachable(blocked, "darwin"), /Local Network/);
  assert.equal(unreachable(blocked, "linux"), away);
  assert.equal(
    unreachable({ cause: { code: "ECONNREFUSED" } }, "darwin"),
    away,
  );
});
