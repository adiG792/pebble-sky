const { Worker } = require("node:worker_threads");

// The microphone key of a Mac's keyboard, which otherwise starts Dictation. A
// thread of its own watches it, because every key waits for the answer and
// Pebble's main thread can be busy. When Pebble quits or crashes, macOS removes
// the watch by itself, and the key does again what it did before.
class MicKey {
  constructor({
    press,
    createWorker = (shared) =>
      new Worker(require.resolve("./mic-key-worker"), {
        workerData: shared,
        stdout: true,
        stderr: true,
        env: {},
      }),
    wake = stopLoop,
  }) {
    Object.assign(this, { press, createWorker, wake });
    this.failures = 0;
    this.earlier = 0;
  }
  set(on) {
    if (on) this.start();
    else this.close();
  }
  start() {
    // A Mac where this fails must not start one thread after another.
    if (this.current || this.failures > 2) return;
    const shared = new SharedArrayBuffer(16);
    const current = (this.current = {
      flags: new Int32Array(shared, 0, 2),
      loop: new BigInt64Array(shared, 8, 1),
    });
    const ended = () => {
      if (current.ended) return;
      current.ended = true;
      if (this.current !== current) return;
      this.forget();
      this.failures++;
    };
    const worker = (current.worker = this.createWorker(shared));
    worker.on("message", () => {
      if (this.current === current) this.press();
    });
    worker.on("error", ended);
    worker.on("exit", ended);
    worker.unref?.();
  }
  close() {
    const { current } = this;
    if (!current) return;
    this.forget();
    Atomics.store(current.flags, 0, 1);
    Atomics.notify(current.flags, 0);
    const loop = Atomics.load(current.loop, 0);
    // Otherwise it notices within a second.
    if (loop && !current.ended) this.wake(loop);
  }
  forget() {
    this.earlier = this.taken;
    this.current = undefined;
  }
  // The system counts these like any other key. They aren't typing.
  get taken() {
    const { current } = this;
    return this.earlier + (current ? Atomics.load(current.flags, 1) : 0);
  }
}
let stop;
function stopLoop(loop) {
  stop ??= require("koffi")
    .load("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    .func("void CFRunLoopStop(void *)");
  stop(loop);
}
module.exports = { MicKey };
