// Every key press waits for this thread, so it does nothing else. It looks at
// the number of a key and never at what it types, and keeps none of it.
const { parentPort, workerData } = require("node:worker_threads");
const ffi = require("koffi");
const { watch } = require("./mic-key-tap");

function macKeyboard(loopAt) {
  const frameworks = "/System/Library/Frameworks";
  const graphics = ffi.load(
    frameworks + "/ApplicationServices.framework/ApplicationServices",
  );
  const core = ffi.load(
    frameworks + "/CoreFoundation.framework/CoreFoundation",
  );
  const system = ffi.load("/usr/lib/libSystem.B.dylib");
  const Tap = ffi.pointer(
    ffi.proto(
      "void *SkyKeyTap(void *proxy, uint32_t type, void *event, void *info)",
    ),
  );
  const create = graphics.func("CGEventTapCreate", "void *", [
    "uint32_t",
    "uint32_t",
    "uint32_t",
    "uint64_t",
    Tap,
    "void *",
  ]);
  const enable = graphics.func("void CGEventTapEnable(void *, bool)");
  const field = graphics.func(
    "int64_t CGEventGetIntegerValueField(void *, uint32_t)",
  );
  const flags = graphics.func("uint64_t CGEventGetFlags(void *)");
  const trusted = graphics.func("bool AXIsProcessTrusted()");
  const source = core.func(
    "void *CFMachPortCreateRunLoopSource(void *, void *, long)",
  );
  const add = core.func("void CFRunLoopAddSource(void *, void *, void *)");
  const invalidate = core.func("void CFMachPortInvalidate(void *)");
  const release = core.func("void CFRelease(void *)");
  const run = core.func("int32_t CFRunLoopRunInMode(void *, double, bool)");
  const mode = ffi.decode(
    core.symbol("kCFRunLoopDefaultMode", "void *"),
    "void *",
  );
  // The main thread uses it to end the wait, so it stays valid.
  const loop = core.func("void *CFRetain(void *)")(
    core.func("void *CFRunLoopGetCurrent()")(),
  );
  Atomics.store(loopAt, 0, loop);
  // The news that somebody changed a permission. Reading it asks nobody.
  const token = [0],
    news = [0];
  const heard =
    system.func("uint32_t notify_register_check(const char *, _Out_ int *)")(
      "com.apple.tcc.access.changed",
      token,
    ) === 0;
  const look = system.func("uint32_t notify_check(int, _Out_ int *)");
  const pass = ffi.register((_, type, event) => event, Tap);
  let answer;
  // Among the keys of this login (1), first or last in line, and allowed to keep
  // one (0). It only works with the permission to click and type.
  const open = (place, events, callback) =>
    create(1, place, 0, events, callback, null);
  const remove = (tap) => {
    enable(tap, false);
    invalidate(tap);
    release(tap);
  };
  return {
    key: (event) => Number(field(event, 9)),
    repeats: (event) => !!Number(field(event, 8)),
    flags,
    enable,
    remove,
    // macOS may remember an old yes to the usual question. It has to look when
    // somebody makes a tap, here one that no event reaches. But a tap without the
    // permission could make macOS ask for it, so an app without it never tries.
    allowed() {
      if (!trusted()) return false;
      const probe = open(1, 1, pass);
      if (probe) remove(probe);
      return !!probe;
    },
    create(handle) {
      if (answer) ffi.unregister(answer);
      answer = ffi.register((_, type, event) => handle(type, event), Tap);
      const tap = open(0, (1 << 10) | (1 << 11), answer);
      if (!tap) return;
      const input = source(null, tap, 0);
      add(loop, input, mode);
      release(input);
      return tap;
    },
    // False if there is nothing left to wait for.
    run: (seconds) => run(mode, seconds, false) !== 1,
    changed: () => heard && !look(token[0], news) && news[0] !== 0,
  };
}

const flags = new Int32Array(workerData, 0, 2);
const loopAt = new BigInt64Array(workerData, 8, 1);
// The main thread hears of it at once, although this one never pauses.
watch(macKeyboard(loopAt), flags, () => parentPort.postMessage("press"));
parentPort.close();
