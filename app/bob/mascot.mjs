// Procedural plush mascot animations for Bob (ported from Notchling, MIT).
const sin = Math.sin;
const PI = Math.PI;
const smooth = (a, b, t) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const env = (t, a, b, c = Infinity, d = Infinity) =>
  smooth(a, b, t) * (1 - smooth(c, d, t));
const hop = (t, period) => Math.abs(sin((PI * t) / period));
const k = (ctx) => (ctx.reduced ? 0.4 : 1);

const rest = (t, ctx) => {
  const r = k(ctx);
  const sway = sin(t * 0.9) * 0.05 * r;
  const breath = sin(t * 1.7) * 0.006 * r;
  const tilt = Math.max(0, sin(t * 0.7)) ** 10 * 0.14 * r;
  return {
    hipsMove: [0, breath, 0],
    hips: [0, 0, sway * 0.5],
    spine: [breath * 3, 0, -sway * 0.3],
    head: [0.03, sin(t * 0.45) * 0.08 * r, tilt - sway * 0.4],
    lUpperArm: [0, 0, 0.12 + sway * 0.4],
    rUpperArm: [0, 0, -0.12 + sway * 0.4],
    lForeArm: [0, 0, 0],
    rForeArm: [0, 0, 0],
  };
};

const TORSO = ["spine", "chest", "upperChest", "neck", "head"];
const KEEP = 0.2;
const ARM_MAX = 2.2;
const clamp = (x, m) => Math.max(-m, Math.min(m, x));

function rigid(p) {
  const out = { ...p };
  const hips = [...(p.hips ?? [0, 0, 0])];
  for (const n of TORSO) {
    const r = p[n];
    if (!r) continue;
    for (let i = 0; i < 3; i++) {
      hips[i] +=
        (r[i] ?? 0) * (1 - KEEP) * (n === "head" || n === "neck" ? 0.6 : 1);
    }
    out[n] = [(r[0] ?? 0) * KEEP, (r[1] ?? 0) * KEEP, (r[2] ?? 0) * KEEP];
  }
  out.hips = [clamp(hips[0], 0.35), clamp(hips[1], 0.5), clamp(hips[2], 0.3)];
  for (const n of ["lUpperArm", "rUpperArm"]) {
    const r = p[n];
    if (r)
      out[n] = [
        clamp(r[0] ?? 0, ARM_MAX),
        r[1] ?? 0,
        clamp(r[2] ?? 0, ARM_MAX),
      ];
  }
  for (const n of ["lUpperLeg", "rUpperLeg"]) {
    const r = out[n] ?? [0, 0, 0];
    if (!(Math.abs(r[0] ?? 0) > 1)) {
      out[n] = [
        (r[0] ?? 0) - out.hips[0],
        r[1] ?? 0,
        (r[2] ?? 0) - out.hips[2],
      ];
    }
  }
  return out;
}

const over = (t, ctx, p) => {
  const base = rest(t, ctx);
  if (!ctx.reduced) return rigid({ ...base, ...p });
  return rigid({
    ...base,
    ...Object.fromEntries(
      Object.entries(p).map(([n, v]) => [n, v.map((x) => (x ?? 0) * 0.5)]),
    ),
  });
};

const wave = (side, t, speed = 9) => {
  const w = sin(t * speed) * 0.35;
  return side === 1
    ? { lUpperArm: [-0.4, 0, 2.3 + w], lForeArm: [0, 0, 0.3 + w * 0.6] }
    : { rUpperArm: [-0.4, 0, -2.3 - w], rForeArm: [0, 0, -0.3 - w * 0.6] };
};

const armsUp = (lift, wiggle = 0) => ({
  lUpperArm: [-0.3 * lift, 0, 2.4 * lift + wiggle],
  rUpperArm: [-0.3 * lift, 0, -2.4 * lift - wiggle],
});

const idle = (t, ctx) => rigid(rest(t, ctx));

const listening = (t, ctx) =>
  over(t, ctx, {
    hipsMove: [0, t < 0.5 ? hop(t, 0.5) * 0.05 : 0, 0],
    spine: [0.12, 0, 0],
    head: [0.08, 0, 0.18 * smooth(0.4, 0.9, t)],
    lUpperArm: [-0.25, 0, 0.35],
    rUpperArm: [-0.25, 0, -0.35],
  });

const working = (t, ctx) => {
  const f = ctx.reduced ? 7 : 13;
  const l = Math.max(0, sin(t * f));
  const r = Math.max(0, sin(t * f + PI));
  return over(t, ctx, {
    hipsMove: [0, (l + r) * 0.004, 0],
    spine: [0.15, 0, (l - r) * 0.03],
    head: [0.2, sin(t * 0.8) * 0.06, 0],
    lUpperArm: [-1.1 + l * 0.3, 0, 0.25],
    rUpperArm: [-1.1 + r * 0.3, 0, -0.25],
    lForeArm: [-0.4, 0, 0],
    rForeArm: [-0.4, 0, 0],
  });
};

const failed = (t, ctx) => {
  const wob = sin(t * 22) * Math.exp(-t * 3) * 0.3;
  return over(t, ctx, {
    hipsMove: [0, t < 0.25 ? hop(t, 0.25) * 0.04 : 0, 0],
    hips: [0, wob, 0],
    spine: [0.15 * smooth(0.6, 1.2, t), 0, 0],
    head: [0.25 * smooth(0.6, 1.2, t), -wob, 0],
    lUpperArm: [0, 0, 0.05],
    rUpperArm: [0, 0, -0.05],
  });
};

const needsAttention = (t, ctx) => {
  const p = t % 2.2;
  const h = p < 0.8 ? hop(p, 0.4) : 0;
  return over(t, ctx, {
    hipsMove: [0, h * 0.06, 0],
    spine: [-0.08, 0, 0],
    head: [-0.1, 0, sin(t * 2) * 0.1],
    ...wave(-1, t, 10),
  });
};

const done = (t, ctx) => {
  const up = env(t, 0, 0.25, 1.6, 2.2);
  return over(t, ctx, {
    hipsMove: [0, t < 1.2 ? hop(t, 0.6) * 0.08 : 0, 0],
    hips: [
      0,
      sin(t * 7) * 0.12 * smooth(1.2, 1.5, t) * (1 - smooth(2.5, 3, t)),
      0,
    ],
    spine: [-0.1 * up, 0, 0],
    head: [-0.15 * up, 0, sin(t * 7) * 0.08 * smooth(1.2, 1.5, t)],
    ...armsUp(up, sin(t * 12) * 0.15 * up),
  });
};

const dance = (t, ctx) => {
  const b = 2.2;
  const s = sin(t * PI * b);
  return over(t, ctx, {
    hipsMove: [s * 0.03, hop(t, 1 / b) * 0.05, 0],
    hips: [0, s * 0.3, s * 0.1],
    head: [0, -s * 0.2, s * 0.15],
    lUpperArm: [-0.3, 0, 1.2 + 1.1 * Math.max(0, s)],
    rUpperArm: [-0.3, 0, -1.2 - 1.1 * Math.max(0, -s)],
    lUpperLeg: [0, 0, -s * 0.15],
    rUpperLeg: [0, 0, -s * 0.15],
  });
};

const sleep = (t, ctx) =>
  over(t, ctx, {
    hipsMove: [0, -0.07 * smooth(0, 0.6, t) + sin(t * 1.1) * 0.006 * k(ctx), 0],
    lUpperLeg: [-1.4, 0, 0.15],
    rUpperLeg: [-1.4, 0, -0.15],
    lLowerLeg: [0, 0, 0],
    rLowerLeg: [0, 0, 0],
    spine: [0.2, 0, sin(t * 0.4) * 0.04],
    head: [0.4 + sin(t * 1.1) * 0.05, 0, 0.15],
    lUpperArm: [0, 0, 0.3],
    rUpperArm: [0, 0, -0.3],
  });

export const MASCOT_ANIMS = {
  idle,
  sleep,
  listening,
  working,
  needs_attention: needsAttention,
  done,
  failed,
  dance,
};
