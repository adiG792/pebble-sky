// Lets a small device in the room, like a desk charm with a button and a light,
// start Pebble listening, send it a request and show how it's going. Off until
// somebody turns it on. The protocol is in docs/devices.md.
//
// A device is only another way to ask. It can't approve anything: whatever
// Pebble asks before doing, it still asks on this computer.
const { createServer } = require("node:http");
const {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} = require("node:crypto");
const { networkInterfaces } = require("node:os");
const { WebSocketServer } = require("ws");

const protocol = 1;
const port = 47615;
const codeLife = 5 * 60000;
const mostDevices = 10;
const states = ["idle", "listening", "working", "needs_you", "done", "failed"];

const digest = (text) => createHash("sha256").update(text).digest("hex");
const same = (a, b) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const plain = (text, most) =>
  String(text ?? "")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim()
    .slice(0, most);

// Only this computer, its own network and Tailscale. Never the internet, even
// if a router passes something on.
function nearby(address = "") {
  const ip = address.replace(/^::ffff:/, "");
  const [a, b] = ip.split(".").map(Number);
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip === "::1";
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}
const addresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((n) => n.family === "IPv4" && !n.internal && nearby(n.address))
    .map((n) => n.address);

class Devices {
  // list: the saved devices, as {id, name, hash}. save(list) keeps them.
  constructor({ list, save, listen, stop, ask, changed, name, at = port }) {
    Object.assign(this, { list, save, listen, stop, ask, changed, name, at });
    this.online = new Map();
    this.now = { state: "idle", text: "" };
  }
  start() {
    if (this.server) return this.ready;
    const server = (this.server = createServer((req, res) =>
      this.answer(req, res).catch(() => this.reply(res, 400, "bad_request")),
    ));
    server.requestTimeout = 10000;
    const sockets = new WebSocketServer({
      noServer: true,
      maxPayload: 8192,
      perMessageDeflate: false,
    });
    server.on("upgrade", (req, socket, head) => {
      const device = this.allowed(req) && this.known(req);
      if (!device || new URL(req.url, "http://x").pathname !== "/v1/connect")
        return socket.end(
          `HTTP/1.1 ${device ? "404 Not Found" : "401 Unauthorized"}\r\nConnection: close\r\n\r\n`,
        );
      sockets.handleUpgrade(req, socket, head, (ws) => this.join(ws, device));
    });
    this.beat = setInterval(() => {
      for (const ws of this.online.values()) {
        if (ws.quiet) ws.terminate();
        ws.quiet = true;
        ws.ping();
      }
    }, 30000);
    this.beat.unref();
    this.ready = new Promise((resolve, reject) => {
      server.once("error", (error) => {
        this.close();
        reject(error);
      });
      server.listen(this.at, "0.0.0.0", () => {
        this.at = server.address().port;
        resolve();
      });
    });
    return this.ready;
  }
  close() {
    clearInterval(this.beat);
    for (const ws of this.online.values()) ws.terminate();
    this.online.clear();
    this.code = null;
    this.server?.close();
    this.server = null;
  }
  // Web pages send where they come from. No device does, and no web page may
  // talk to this.
  allowed(req) {
    return !req.headers.origin && nearby(req.socket.remoteAddress);
  }
  known(req) {
    const [, token] = /^Bearer (\S{20,200})$/.exec(
      req.headers.authorization ?? "",
    ) ?? [, ""];
    const hash = digest(token);
    return token && this.list.find((d) => same(d.hash, hash));
  }
  reply(res, status, body) {
    if (res.headersSent) return;
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Connection: "close",
    });
    res.end(JSON.stringify(typeof body === "string" ? { error: body } : body));
  }
  async answer(req, res) {
    if (!this.allowed(req)) return this.reply(res, 403, "not_allowed");
    const { pathname } = new URL(req.url, "http://x");
    if (req.method === "GET" && pathname === "/v1")
      return this.reply(res, 200, { app: "Pebble Sky", protocol });
    if (req.method !== "POST" || pathname !== "/v1/pair")
      return this.reply(res, 404, "not_found");
    let body = "";
    for await (const piece of req) {
      body += piece;
      if (body.length > 2000) return this.reply(res, 413, "too_large");
    }
    const { code, name } = JSON.parse(body);
    const { code: open } = this;
    if (!open || Date.now() > open.until)
      return this.reply(res, 403, "not_pairing");
    if (!same(digest(String(code)), digest(open.digits))) {
      // Six digits are only safe if nobody can try them all.
      if (++open.wrong >= 5) this.endPairing();
      return this.reply(res, 403, "wrong_code");
    }
    if (this.list.length >= mostDevices)
      return this.reply(res, 409, "too_many_devices");
    const token = randomBytes(32).toString("base64url");
    const device = {
      id: randomBytes(6).toString("hex"),
      name: plain(name, 40) || "Device",
      hash: digest(token),
    };
    this.code = null;
    this.keep([...this.list, device]);
    this.reply(res, 200, { id: device.id, token, protocol });
  }
  keep(list) {
    this.save(list);
    this.list = list;
    this.changed();
  }
  pair() {
    this.code = {
      digits: String(randomInt(1e6)).padStart(6, "0"),
      until: Date.now() + codeLife,
      wrong: 0,
    };
    clearTimeout(this.over);
    this.over = setTimeout(() => this.endPairing(), codeLife);
    this.over.unref();
    this.changed();
  }
  endPairing() {
    clearTimeout(this.over);
    this.code = null;
    this.changed();
  }
  remove(id) {
    this.online.get(id)?.terminate();
    this.keep(this.list.filter((d) => d.id !== id));
  }
  join(ws, device) {
    this.online.get(device.id)?.terminate();
    this.online.set(device.id, ws);
    let count = 0;
    const calm = setInterval(() => (count = 0), 10000);
    calm.unref();
    const send = (message) => ws.send(JSON.stringify(message));
    ws.on("pong", () => (ws.quiet = false));
    ws.on("error", () => {});
    ws.on("close", () => {
      clearInterval(calm);
      if (this.online.get(device.id) !== ws) return;
      this.online.delete(device.id);
      this.changed();
    });
    ws.on("message", (data) => {
      ws.quiet = false;
      if (++count > 30) return ws.close(1008, "too many messages");
      let message;
      try {
        message = JSON.parse(String(data));
      } catch {}
      const text = plain(message?.text, 500);
      if (message?.type === "listen") this.listen();
      else if (message?.type === "stop") this.stop();
      else if (message?.type === "ask" && text) this.ask(text);
      else if (message?.type !== "ping")
        send({ type: "error", error: "unknown_message" });
    });
    send({ type: "hello", app: "Pebble Sky", protocol, computer: this.name });
    send({ type: "state", ...this.now });
    this.changed();
  }
  // Tells every device how it's going. Only a state and a few words.
  tell(state, text = this.now.text) {
    if (!states.includes(state)) return;
    const next = { state, text: plain(text, 120) };
    if (next.state === this.now.state && next.text === this.now.text) return;
    this.now = next;
    for (const ws of this.online.values())
      if (ws.readyState === 1)
        ws.send(JSON.stringify({ type: "state", ...next }));
  }
  status() {
    return {
      on: !!this.server,
      addresses: this.server ? addresses().map((ip) => `${ip}:${this.at}`) : [],
      code: this.code?.digits ?? "",
      list: this.list.map(({ id, name }) => ({
        id,
        name,
        online: this.online.has(id),
      })),
    };
  }
}
module.exports = { Devices, nearby, port };
