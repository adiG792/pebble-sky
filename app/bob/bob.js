// Animated 3D Bob companion for Pebble Sky.
import { AnimationController, blendPose } from "./controller.mjs";
import { BoneMap } from "./boneMap.mjs";
import { MASCOT_ANIMS } from "./mascot.mjs";
import { Poser } from "./pose.mjs";
import { createStage, loadCharacter } from "./scene.mjs";

const canvas = document.getElementById("stage");
const wrap = document.getElementById("bob-wrap");
const ring = document.getElementById("ring");
const bubble = document.getElementById("bubble");
const focusEl = document.getElementById("focus");

const ctrl = new AnimationController();
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let bubbleTimer = null;
let focusState = null;

function setDot(state) {
  ring.className = state || "idle";
}

function showBubble(text, ms = 6500) {
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  clearTimeout(bubbleTimer);
  if (!clean) {
    bubble.hidden = true;
    return;
  }
  bubble.textContent = clean.length > 140 ? clean.slice(0, 139) + "…" : clean;
  bubble.hidden = false;
  if (ms > 0) {
    bubbleTimer = setTimeout(() => {
      bubble.hidden = true;
    }, ms);
  }
}

function formatRemaining(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function renderFocus() {
  if (!focusState || !focusState.active) {
    focusEl.hidden = true;
    return;
  }
  const task = (focusState.task || "Focus").trim().slice(0, 26);
  const tag = focusState.dev ? " [DEV]" : "";
  if (focusState.paused) {
    focusEl.textContent = `⏸ ${task}${tag}`;
  } else if (focusState.ends_at && focusState.ends_at > 0) {
    const rem = focusState.ends_at - Date.now() / 1000;
    focusEl.textContent = `🎯 ${task}${tag} · ${formatRemaining(rem)}`;
  } else {
    focusEl.textContent = `🎯 ${task}${tag}`;
  }
  focusEl.hidden = false;
}

setInterval(renderFocus, 1000);

// Clicking Bob opens Pebble's bar.
wrap.addEventListener("click", () => {
  window.bobBridge?.openBar?.();
});

// Mouse hover toggle so Bob stays click-through everywhere else.
let isOver = false;
const updateOver = (over) => {
  if (over === isOver) return;
  isOver = over;
  window.bobBridge?.hover?.(over);
};
wrap.addEventListener("mouseenter", () => updateOver(true));
wrap.addEventListener("mouseleave", () => updateOver(false));

window.bobBridge?.onEvent?.((ev) => {
  if (!ev || typeof ev !== "object") return;
  const now = performance.now() / 1000;
  if (ev.state) {
    ctrl.push(ev.state, now);
    setDot(ev.state);
  }
  if (typeof ev.bubble === "string") {
    showBubble(ev.bubble, ev.state === "working" ? 12_000 : 6500);
  }
  if ("focus" in ev) {
    focusState = ev.focus;
    renderFocus();
  }
});

// Boot Three.js + Bob GLB mascot.
const { renderer, scene, camera } = createStage(canvas);
let poser = null;
try {
  const { root } = await loadCharacter("./mascot.glb");
  scene.add(root);
  poser = new Poser(root, new BoneMap(root));
} catch (err) {
  console.error("[bob] failed to load mascot.glb:", err);
}

// Bob is on screen all day. At rest he needs far fewer pictures a second.
const pace = { idle: 24, sleep: 8 };
let drawn = 0;
const tick = (ms) => {
  requestAnimationFrame(tick);
  const now = ms / 1000;
  const rate = !ctrl.queue.length && pace[ctrl.current];
  if (rate && ctrl.fade(now) >= 1 && ms - drawn < 1000 / rate - 4) return;
  drawn = ms;
  ctrl.update(now);
  setDot(ctrl.current);
  if (poser) {
    const cur = MASCOT_ANIMS[ctrl.current](now - ctrl.since, { reduced });
    const prev = MASCOT_ANIMS[ctrl.prev](now - ctrl.prevSince, { reduced });
    const w = ctrl.fade(now);
    poser.apply(w < 1 ? blendPose(prev, cur, w) : cur);
  }
  renderer.render(scene, camera);
};
requestAnimationFrame(tick);
