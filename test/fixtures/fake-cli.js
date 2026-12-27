#!/usr/bin/env node
// Stands in for claude, agy or muse. It answers with what FAKE_REPLIES holds,
// one for each request, and writes down what it was given.
const fs = require("node:fs");
const { createInterface } = require("node:readline");
// The test runner starts every file in here by itself.
if (!process.env.FAKE_LOG) process.exit(0);
const args = process.argv.slice(2);
const log = (entry) =>
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(entry) + "\n");
const say = (event) => process.stdout.write(JSON.stringify(event) + "\n");
const replies = JSON.parse(process.env.FAKE_REPLIES || '["Hello."]');
const reply = () => {
  const count = fs
    .readFileSync(process.env.FAKE_LOG, "utf8")
    .split("\n")
    .filter((line) => line.includes('"asked"')).length;
  return replies[Math.min(count, replies.length) - 1];
};
const value = (flag) => args[args.indexOf(flag) + 1];
log({
  started: args,
  keys: Object.keys(process.env).filter((k) => /_API_KEY$/.test(k)),
});

if (args[0] === "exec") {
  const images = args.flatMap((a, i) => (a === "--image" ? [args[i + 1]] : []));
  log({
    asked: fs.readFileSync(value("--prompt-file"), "utf8"),
    images: images.map((file) => fs.readFileSync(file, "base64")),
  });
  const text = reply();
  if (text === "SIGNED OUT") {
    console.error("missing meta credentials: run `muse login`");
    process.exit(1);
  }
  say({ payload_type: "run.output.delta", payload: { text } });
  say({
    payload_type: "run.terminal.completed",
    payload: { terminal: "completed", text, reason: null },
  });
} else {
  const claude = args.includes("--system-prompt-file");
  if (claude)
    log({ system: fs.readFileSync(value("--system-prompt-file"), "utf8") });
  createInterface({ input: process.stdin }).on("line", (line) => {
    const message = JSON.parse(line);
    log({ asked: message, pid: process.pid });
    const text = reply();
    if (text === "HANG") return;
    if (text === "DIE") process.exit(1);
    if (!claude) {
      say({
        event: "step_update",
        step_update: { step_type: "agent_response", text_delta: text },
      });
      return say({ event: "result", result: { status: "SUCCESS" } });
    }
    if (text.startsWith("ERROR "))
      return say({ type: "result", is_error: true, result: text.slice(6) });
    for (const piece of text.match(/[\s\S]{1,7}/g))
      say({
        type: "stream_event",
        event: { delta: { type: "text_delta", text: piece } },
      });
    say({ type: "result", is_error: false, result: text });
  });
}
