#!/usr/bin/env node
// A pretend charm for the terminal. It pairs with Pebble Sky and then works
// like a small device with one button. Read docs/devices.md to make a real one.
//
//   node examples/device.js 192.168.1.20:47615 123456   the first time
//   node examples/device.js 192.168.1.20:47615          after that
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const WebSocket = require("ws");

const [address, code] = process.argv.slice(2);
const saved = path.join(__dirname, ".device.json");

async function pair() {
  const reply = await fetch(`http://${address}/v1/pair`, {
    method: "POST",
    body: JSON.stringify({ code, name: "Example charm" }),
  });
  const answer = await reply.json();
  if (!reply.ok) throw Error("Pairing failed: " + answer.error);
  fs.writeFileSync(saved, JSON.stringify(answer), { mode: 0o600 });
}
function connect(token, wait = 1000) {
  const ws = new WebSocket(`ws://${address}/v1/connect`, {
    headers: { Authorization: "Bearer " + token },
  });
  ws.on("open", () => {
    wait = 1000;
    console.log("Connected. Enter listens, s stops, other text is a request.");
  });
  ws.on("message", (data) => {
    const { type, state, text } = JSON.parse(String(data));
    if (type === "state") console.log(`[${state}] ${text}`);
  });
  ws.on("error", (error) => console.log(error.message));
  ws.on("close", () =>
    setTimeout(() => connect(token, Math.min(wait * 2, 30000)), wait),
  );
  lines.removeAllListeners("line");
  lines.on("line", (line) => {
    const text = line.trim();
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify(
        text === ""
          ? { type: "listen" }
          : text === "s"
            ? { type: "stop" }
            : { type: "ask", text },
      ),
    );
  });
}

if (!address) {
  console.log("node examples/device.js ADDRESS:PORT [CODE]");
  process.exit(1);
}
const lines = readline.createInterface({ input: process.stdin });
(code ? pair() : Promise.resolve())
  .then(() => connect(JSON.parse(fs.readFileSync(saved, "utf8")).token))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
