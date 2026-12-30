// What happens to the microphone key, apart from macOS itself.
// The key arrives as an ordinary key with this number. Dictation listens for it
// after an event tap, so it never starts for a key that is taken here.
const micKey = 176;
const keyDown = 10,
  keyUp = 11;
const disabled = [0xfffffffe, 0xffffffff];
// Shift, Control, Option and Command. With one of them it's another shortcut.
const modifiers = 0b1111 << 17;
// Without the permission, look again after this many seconds, in case macOS
// didn't say that it changed. Asking all the time would wear macOS out.
const pauses = [1, 5, 30, 300];

class MicKeyTap {
  // `took` hears of every key that was kept, `press` only of new presses.
  constructor(mac, press, took) {
    Object.assign(this, { mac, press, took });
    this.held = false;
    this.on = false;
  }
  // Whether the key was meant for Pebble. Everything else goes on untouched.
  takes(type, event) {
    if (type !== keyDown && type !== keyUp) return false;
    if (this.mac.key(event) !== micKey) return false;
    if (type === keyUp) {
      const { held } = this;
      this.held = false;
      return held;
    }
    if (this.mac.repeats(event)) return this.held;
    this.held = !(Number(this.mac.flags(event)) & modifiers);
    if (this.held) this.press();
    return this.held;
  }
  // macOS waits for this before any app gets the key. Return the event to let it
  // go on, or null to keep it.
  handle(type, event) {
    try {
      if (disabled.includes(type)) {
        // It stopped waiting for an answer, or the permission is gone.
        this.on = false;
        this.check();
        return event;
      }
      if (!this.takes(type, event)) return event;
      if (type === keyDown) this.took?.();
      return null;
    } catch {
      return event;
    }
  }
  // Without the permission, macOS would hold back every key until it gives up
  // waiting. So the tap is only on while Pebble has it.
  check() {
    const on = this.mac.allowed() && (!!this.tap || this.make());
    if (this.tap && (on || this.on)) this.mac.enable(this.tap, on);
    if (on !== this.on) this.held = false;
    return (this.on = on);
  }
  make() {
    this.tap = this.mac.create((type, event) => this.handle(type, event));
    return !!this.tap;
  }
  close() {
    if (this.tap) this.mac.remove(this.tap);
    this.tap = undefined;
    this.on = false;
  }
}
// Runs until the first of the `flags` says stop, and counts in the second one.
// Nothing else can run in this thread meanwhile.
function watch(mac, flags, press) {
  const tap = new MicKeyTap(mac, press, () => Atomics.add(flags, 1, 1));
  const stopped = () => Atomics.load(flags, 0) !== 0;
  let again = false,
    tries = 0,
    waited = 0;
  try {
    mac.changed();
    tap.check();
    while (!stopped()) {
      // The tap only works while this runs. It ends early if the tap is gone.
      if (tap.on && !mac.run(1)) tap.close();
      if (stopped()) break;
      if (!tap.on) {
        Atomics.wait(flags, 0, 0, 1000);
        waited++;
      } else tries = waited = 0;
      // The answer can come a little later than the news of it.
      const changed = mac.changed();
      const late = !tap.on && waited >= pauses[Math.min(tries, 3)];
      if (changed || again || late) {
        if (late) {
          tries++;
          waited = 0;
        }
        tap.check();
      }
      again = changed;
    }
  } finally {
    tap.close();
  }
}
module.exports = { MicKeyTap, watch, micKey };
