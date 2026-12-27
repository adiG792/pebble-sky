// Animation state machine & pose blending for Bob (ported from Notchling, MIT).
export const FADE = 0.25;
export const MIN_SHOW = 1.2;
export const IDLE_AFTER = 20;
export const SLEEP_AFTER = 300;
const MAX_QUEUE = 2;

const WORK = 1;
export const PRIORITY = {
  idle: 0,
  sleep: 0,
  listening: WORK,
  working: WORK,
  done: 2,
  dance: 2,
  failed: 3,
  needs_attention: 4,
};
export const ONE_SHOT = {
  done: 2.6,
  failed: 2.8,
  dance: 8,
};

export class AnimationController {
  constructor() {
    this.current = "idle";
    this.since = 0;
    this.prev = "idle";
    this.prevSince = 0;
    this.queue = [];
    this.lastEvent = 0;
  }

  push(state, now) {
    if (!(state in PRIORITY)) return;
    this.lastEvent = now;
    if (state === (this.queue.at(-1) ?? this.current)) return;
    this.queue.push(state);
    if (this.queue.length > MAX_QUEUE) this.queue.shift();
  }

  update(now) {
    const shown = now - this.since;
    if (this.queue.length) {
      if (shown < MIN_SHOW && PRIORITY[this.current] > 0) return;
      let best = 0;
      this.queue.forEach((s, i) => {
        if (PRIORITY[s] > PRIORITY[this.queue[best]]) best = i;
      });
      this.enter(this.queue[best], now);
      this.queue.splice(0, best + 1);
      return;
    }
    const oneShot = ONE_SHOT[this.current];
    if (
      oneShot
        ? shown >= oneShot
        : this.current !== "idle" &&
          this.current !== "sleep" &&
          this.current !== "needs_attention" &&
          now - this.lastEvent >= IDLE_AFTER
    ) {
      this.enter("idle", now);
    } else if (this.current === "idle" && now - this.lastEvent >= SLEEP_AFTER) {
      this.enter("sleep", now);
    }
  }

  fade(now) {
    return Math.min(1, (now - this.since) / FADE);
  }

  enter(state, now) {
    this.prev = this.current;
    this.prevSince = this.since;
    this.current = state;
    this.since = now;
  }
}

const lerp = (a, b, w) => a + (b - a) * w;

export function blendPose(a, b, w) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? [0, 0, 0];
    const y = b[k] ?? [0, 0, 0];
    out[k] = [
      lerp(x[0], y[0], w),
      lerp(x[1], y[1], w),
      lerp(x[2], y[2], w),
      lerp(x[3] ?? 0, y[3] ?? 0, w),
    ];
  }
  return out;
}
