const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter, once } = require("node:events");
const { join } = require("node:path");
const { Worker } = require("node:worker_threads");
const { MicKey } = require("../app/mic-key");
const { MicKeyTap, watch } = require("../app/mic-key-tap");

const down = 10,
  up = 11,
  fn = 0x800100,
  shift = 1 << 17,
  command = 1 << 20;
const key = (code, { flags = fn, repeats = false } = {}) => ({
  code,
  flags,
  repeats,
});
// Just enough of macOS around the tap.
function keyboard(more) {
  const mac = {
    tap: null,
    access: true,
    log: [],
    key: (event) => event.code,
    flags: (event) => BigInt(event.flags),
    repeats: (event) => event.repeats,
    allowed: () => mac.access,
    create: (handle) => (mac.tap = { handle, on: true }),
    enable: (tap, on) => {
      tap.on = on;
      mac.log.push(on);
    },
    remove: (tap) => {
      tap.on = false;
      mac.tap = null;
    },
    ...more,
  };
  let presses = 0,
    taken = 0;
  const tap = new MicKeyTap(
    mac,
    () => presses++,
    () => taken++,
  );
  return { mac, tap, presses: () => presses, taken: () => taken };
}

test("the microphone key is Pebble's, and Dictation never hears of it", () => {
  const { mac, tap, presses, taken } = keyboard();
  assert.equal(tap.check(), true);
  const send = (type, event) => mac.tap.handle(type, event);
  assert.equal(send(down, key(176)), null);
  // Holding it down is one press, and its end is no news for anyone either.
  assert.equal(send(down, key(176, { repeats: true })), null);
  assert.equal(send(up, key(176)), null);
  assert.equal(presses(), 1);
  assert.equal(taken(), 2);
  assert.equal(send(down, key(176)), null);
  assert.equal(presses(), 2);
});

test("every other key goes on untouched", () => {
  const { mac, tap, presses, taken } = keyboard();
  tap.check();
  // A letter, F5 as a function key, Spotlight and Do Not Disturb, Escape.
  for (const code of [0, 96, 177, 178, 53])
    for (const type of [down, up]) {
      const event = key(code);
      assert.equal(mac.tap.handle(type, event), event);
    }
  // With another key held it's a shortcut of somebody else.
  for (const flags of [fn | shift, fn | command]) {
    const event = key(176, { flags });
    assert.equal(mac.tap.handle(down, event), event);
    assert.equal(mac.tap.handle(up, event), event);
  }
  // Kinds of events it never asked for.
  assert.equal(mac.tap.handle(12, "modifiers"), "modifiers");
  assert.equal(presses() + taken(), 0);
});

test("a fault never swallows somebody's key", () => {
  const { mac, tap } = keyboard({
    key() {
      throw Error("broken");
    },
  });
  tap.check();
  const event = key(176);
  assert.equal(mac.tap.handle(down, event), event);
});

test("without the permission, no key waits for Pebble", () => {
  const { mac, tap } = keyboard({ access: false });
  assert.equal(tap.check(), false);
  assert.equal(mac.tap, null);
  mac.access = true;
  assert.equal(tap.check(), true);
  assert.equal(mac.tap.on, true);
  // Turned off in System Settings while Pebble runs.
  mac.access = false;
  assert.equal(tap.check(), false);
  assert.equal(mac.tap.on, false);
  mac.access = true;
  assert.equal(tap.check(), true);
  assert.equal(mac.tap.on, true);
});

test("the key works again after macOS stopped waiting for an answer", () => {
  const { mac, tap, presses } = keyboard();
  tap.check();
  mac.tap.on = false;
  mac.tap.handle(0xfffffffe, null);
  assert.equal(mac.tap.on, true);
  mac.tap.handle(down, key(176));
  assert.equal(presses(), 1);
  // It must not turn itself on again if the permission is why.
  mac.access = false;
  mac.tap.on = false;
  mac.tap.handle(0xffffffff, null);
  assert.equal(mac.tap.on, false);
});

test("the watch follows the permission and removes itself at the end", (t) => {
  // Waiting takes no time here.
  t.mock.method(Atomics, "wait", () => "timed-out");
  const flags = new Int32Array(new SharedArrayBuffer(8));
  let round = 0;
  let presses = 0;
  const seen = [];
  const { mac } = keyboard({
    access: false,
    changed: () => {
      round++;
      // The news comes first, the new answer a moment later.
      if (round === 4) return true;
      if (round === 5) mac.access = true;
      return false;
    },
    run: () => {
      seen.push(mac.tap.on);
      mac.tap.handle(down, key(176));
      mac.tap.handle(up, key(176));
      Atomics.store(flags, 0, 1);
      return true;
    },
  });
  watch(mac, flags, () => presses++);
  assert.deepEqual(seen, [true]);
  assert.equal(presses, 1);
  assert.equal(flags[1], 1);
  assert.equal(mac.tap, null);
});

test("Pebble looks for the permission less and less often", (t) => {
  let seconds = 0;
  t.mock.method(Atomics, "wait", () => (seconds++, "timed-out"));
  const flags = new Int32Array(new SharedArrayBuffer(8));
  const asked = [];
  const { mac } = keyboard({
    allowed: () => {
      asked.push(seconds);
      return false;
    },
    changed: () => {
      if (seconds > 700) Atomics.store(flags, 0, 1);
      return false;
    },
  });
  watch(mac, flags, assert.fail);
  assert.deepEqual(asked, [0, 1, 6, 36, 336, 636]);
});

function setup() {
  const workers = [];
  let presses = 0;
  const woken = [];
  const micKey = new MicKey({
    press: () => presses++,
    wake: (loop) => woken.push(loop),
    createWorker(shared) {
      const worker = Object.assign(new EventEmitter(), { shared, unref() {} });
      workers.push(worker);
      return worker;
    },
  });
  return { micKey, workers, woken, presses: () => presses };
}

test("the key belongs to Pebble only while it's turned on", () => {
  const { micKey, workers, woken, presses } = setup();
  micKey.set(false);
  assert.equal(workers.length, 0);
  micKey.set(true);
  micKey.set(true);
  assert.equal(workers.length, 1);
  const [first] = workers;
  new BigInt64Array(first.shared, 8, 1)[0] = 77n;
  const flags = new Int32Array(first.shared, 0, 2);
  first.emit("message", "press");
  assert.equal(presses(), 1);
  flags[1] = 3;
  assert.equal(micKey.taken, 3);
  micKey.set(false);
  assert.equal(flags[0], 1);
  assert.deepEqual(woken, [77n]);
  // A press on its way at that moment changes nothing any more.
  first.emit("message", "press");
  assert.equal(presses(), 1);
  // The count never goes back, or it would look like somebody typing.
  assert.equal(micKey.taken, 3);
  first.emit("exit");
  micKey.set(true);
  assert.equal(workers.length, 2);
  assert.equal(micKey.taken, 3);
});

test("a Mac where the watch fails is left alone after a few tries", () => {
  const { micKey, workers } = setup();
  for (let i = 0; i < 6; i++) {
    micKey.set(true);
    workers.at(-1).emit("error", Error("no such library"));
    workers.at(-1).emit("exit", 1);
  }
  assert.equal(workers.length, 3);
});

// The real thing: a thread that never pauses must still get its news out, and
// what a native library asks it must get an answer right away.
test("news from the watching thread arrives while it keeps running", async () => {
  const windows = process.platform === "win32";
  const library = windows
    ? "msvcrt.dll"
    : process.platform === "darwin"
      ? "/usr/lib/libSystem.B.dylib"
      : "libc.so.6";
  const shared = new SharedArrayBuffer(8);
  const worker = new Worker(
    `const { parentPort, workerData } = require("node:worker_threads");
     const ffi = require(${JSON.stringify(require.resolve("koffi"))});
     const flags = new Int32Array(workerData);
     const Compare = ffi.pointer(ffi.proto("int SkyCompare(void *a, void *b)"));
     const sort = ffi.load(${JSON.stringify(library)})
       .func("qsort", "void", ["void *", "size_t", "size_t", Compare]);
     let told = false;
     const compare = ffi.register((a, b) => {
       if (!told) parentPort.postMessage("press");
       told = true;
       Atomics.wait(flags, 0, 0, 5000);
       Atomics.add(flags, 1, 1);
       return 0;
     }, Compare);
     sort(Buffer.alloc(8), 2, 4, compare);`,
    { eval: true, workerData: shared },
  );
  const flags = new Int32Array(shared);
  const [message] = await once(worker, "message");
  assert.equal(message, "press");
  assert.equal(flags[1], 0, "it was still inside the native call");
  Atomics.store(flags, 0, 1);
  Atomics.notify(flags, 0);
  await once(worker, "exit");
  assert.ok(flags[1] > 0);
});

test(
  "the watch starts and ends on a real Mac, also without the permission",
  { skip: process.platform !== "darwin" },
  async () => {
    let worker, failed;
    const micKey = new MicKey({
      press() {},
      createWorker: (shared) =>
        (worker = new Worker(join(__dirname, "../app/mic-key-worker.js"), {
          workerData: shared,
        })),
    });
    micKey.set(true);
    worker.on("error", (error) => (failed = error));
    await once(worker, "online");
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.equal(failed, undefined);
    const ended = once(worker, "exit");
    const start = performance.now();
    micKey.close();
    assert.deepEqual(await ended, [0]);
    // Quitting Pebble must not wait for it.
    assert.ok(performance.now() - start < 900);
  },
);

test(
  "macOS hands the microphone key to Pebble and to nobody else",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const ffi = require("koffi");
    const lib = ffi.load(
      "/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices",
    );
    // Test computers don't all let a program press keys.
    if (!lib.func("bool AXIsProcessTrusted()")())
      return t.skip("needs the permission to click and type");
    const create = lib.func(
      "void *CGEventCreateKeyboardEvent(void *, uint16_t, bool)",
    );
    const flags = lib.func("void CGEventSetFlags(void *, uint64_t)");
    const post = lib.func("void CGEventPost(int, void *)");
    const release = lib.func("void CFRelease(void *)");
    let presses = 0;
    let worker;
    const micKey = new MicKey({
      press: () => presses++,
      createWorker: (shared) =>
        (worker = new Worker(join(__dirname, "../app/mic-key-worker.js"), {
          workerData: shared,
        })),
    });
    micKey.set(true);
    const until = async (test) => {
      for (let i = 0; i < 100 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(test());
    };
    const press = () => {
      for (const isDown of [true, false]) {
        const event = create(null, 176, isDown);
        flags(event, fn);
        post(0, event);
        release(event);
      }
    };
    // It takes a moment until the thread runs.
    const before = Date.now();
    while (!presses && Date.now() - before < 5000) {
      press();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(presses > 0);
    await until(() => micKey.taken === presses);
    const ended = once(worker, "exit");
    micKey.close();
    await ended;
    const last = presses;
    press();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(presses, last);
  },
);
