// Pebble Pi bridge for Pebble Sky (Pebble + animated 3D Bob).
// Reuses the existing ~/.config/pebble/notch.json pairing (mode 0600) — zero re-pairing needed.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const CONFIG_PATH = path.join(os.homedir(), ".config", "pebble", "notch.json");
const MAC_RE = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i;

const MOOD_TO_STATE = {
  listening: "listening",
  waking: "listening",
  thinking: "working",
  focused: "working",
  asking: "needs_attention",
  celebrate: "dance",
  humming: "dance",
  tickled: "dance",
  happy: "done",
  laughing: "done",
  excited: "done",
  love: "done",
  proud: "done",
  wink: "done",
  cool: "done",
  accepted: "done",
  full: "done",
  good_morning: "done",
  recovering: "done",
  stroked: "done",
  speaking: "done",
  sorry: "failed",
  sad: "failed",
  crying: "failed",
  angry: "failed",
  annoyed: "failed",
  scared: "failed",
  sick: "failed",
  queasy: "failed",
  declined: "failed",
  offline: "failed",
  didnt_catch: "failed",
  asleep: "sleep",
  sleepy: "sleep",
  face_down: "sleep",
  bored: "sleep",
  yawn: "sleep",
  neutral: "idle",
  stopped: "idle",
};

function moodToState(mood) {
  return (
    MOOD_TO_STATE[
      String(mood || "")
        .trim()
        .toLowerCase()
    ] || "idle"
  );
}

function normalizeBaseUrl(raw) {
  const s = String(raw || "")
    .trim()
    .replace(/\/+$/, "");
  if (/^wss?:\/\//i.test(s)) {
    return s.replace(/^ws/i, "http").replace(/\/pebble\/.*$/, "");
  }
  if (/^https?:\/\//i.test(s)) {
    return s.replace(/\/pebble\/.*$/, "");
  }
  return `http://${s}`;
}

function eventsWsUrl(baseUrl) {
  return normalizeBaseUrl(baseUrl).replace(/^http/i, "ws") + "/pebble/events";
}

function shortBubble(text, max = 120) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

function mapPebbleEvent(msg) {
  if (!msg || typeof msg !== "object") return null;
  const out = {};
  if (msg.focus && (msg.type === "snapshot" || msg.type === "focus")) {
    out.focus = msg.focus;
  }
  if (msg.mood && (msg.type === "snapshot" || msg.type === "mood")) {
    out.state = moodToState(msg.mood);
  }
  if (
    msg.transcript &&
    (msg.type === "snapshot" || msg.type === "transcript")
  ) {
    const { you = "", pebble = "", speaking = false } = msg.transcript;
    if (speaking && pebble) {
      out.state = "done";
      out.bubble = shortBubble(pebble);
    } else if (!speaking && pebble && you) {
      out.bubble = shortBubble(pebble);
    } else if (you) {
      out.state = "working";
      out.bubble = shortBubble(`"${you}"`);
    }
  }
  return Object.keys(out).length ? out : null;
}

function loadConfig(configPath = CONFIG_PATH) {
  const envUrl = process.env.PEBBLE_URL;
  const envId = process.env.PEBBLE_DEVICE_ID;
  const envTok = process.env.PEBBLE_TOKEN;
  if (envUrl && envId && envTok) {
    return {
      url: normalizeBaseUrl(envUrl),
      deviceId: envId.trim().toLowerCase(),
      token: envTok.trim(),
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (
      raw &&
      typeof raw.url === "string" &&
      typeof raw.deviceId === "string" &&
      typeof raw.token === "string"
    ) {
      const cfg = {
        url: normalizeBaseUrl(raw.url),
        deviceId: raw.deviceId.trim().toLowerCase(),
        token: raw.token.trim(),
      };
      if (cfg.url && MAC_RE.test(cfg.deviceId) && cfg.token) return cfg;
    }
  } catch {
    // not paired yet
  }
  return null;
}

function startPebbleBridge({
  onBobEvent,
  onMacCommand,
  configPath = CONFIG_PATH,
}) {
  const cfg = loadConfig(configPath);
  let ws = null;
  let stopped = false;
  let retryMs = 2000;
  let retryTimer = null;
  let pingTimer = null;
  const seen = new Set();

  function clearTimers() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function closeSocket() {
    clearTimers();
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
  }

  function scheduleRetry() {
    if (stopped || !cfg || retryTimer) return;
    const wait = retryMs;
    retryMs = Math.min(15_000, retryMs * 2);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, wait);
    retryTimer.unref?.();
  }

  function connect() {
    if (stopped || !cfg) return;
    closeSocket();
    const WebSocket = require("ws");
    const target = eventsWsUrl(cfg.url);
    try {
      ws = new WebSocket(target, {
        headers: {
          "Device-Id": cfg.deviceId,
          Authorization: `Bearer ${cfg.token}`,
        },
      });
    } catch (err) {
      console.warn("[pebble] WebSocket error:", err.message);
      scheduleRetry();
      return;
    }
    const mine = ws;
    mine.on("open", () => {
      if (ws !== mine) return;
      retryMs = 2000;
      console.log(`[pebble] connected to ${target}`);
      onBobEvent?.({ state: "idle", bubble: "Pebble connected" });
      pingTimer = setInterval(() => {
        if (ws === mine && mine.readyState === WebSocket.OPEN) {
          try {
            mine.send(JSON.stringify({ type: "ping" }));
          } catch {
            // ignore
          }
        }
      }, 20_000);
      pingTimer.unref?.();
    });
    mine.on("message", (buf) => {
      if (ws !== mine) return;
      let msg;
      try {
        msg = JSON.parse(String(buf));
      } catch {
        return;
      }
      if (
        msg.type === "mac_command" &&
        typeof msg.command === "string" &&
        msg.command.trim()
      ) {
        if (msg.id) {
          if (seen.has(msg.id)) return;
          seen.add(msg.id);
          if (seen.size > 200) seen.delete(seen.values().next().value);
        }
        onMacCommand?.(msg.command.trim().slice(0, 500), msg.id);
        return;
      }
      const ev = mapPebbleEvent(msg);
      if (ev) onBobEvent?.(ev);
    });
    mine.on("close", () => {
      if (ws !== mine) return;
      ws = null;
      clearTimers();
      scheduleRetry();
    });
    mine.on("error", () => {
      // close event handles reconnect
    });
  }

  if (cfg) connect();
  else console.log(`[pebble] bridge idle — no pairing at ${configPath}`);

  return {
    configured: () => !!cfg,
    stop: () => {
      stopped = true;
      closeSocket();
    },
  };
}

module.exports = {
  CONFIG_PATH,
  eventsWsUrl,
  loadConfig,
  mapPebbleEvent,
  moodToState,
  normalizeBaseUrl,
  startPebbleBridge,
};
