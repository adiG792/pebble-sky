#!/usr/bin/env node
// Shares the AI tool that is signed in on this computer with Pebble Sky on
// your other ones. Made for a Raspberry Pi or a PC that is always on. It needs
// Node.js 22.13 or later and nothing else. See docs/hub.md.
const { createServer } = require("node:http");
const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const { homedir, networkInterfaces } = require("node:os");
const { dirname, join } = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { parseArgs } = require("node:util");
const fs = require("node:fs");
const cli = require("../app/cli");

const largest = 16 * 1024 * 1024;
const ways = ["quick", "careful"];
const digest = (text) => createHash("sha256").update(text).digest();

// The key is made once. Whoever has it can use your AI plan, so only you may
// read the file.
function readKey(file) {
  try {
    const { key } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof key === "string" && key.length >= 20) return key;
  } catch {
    // First start.
  }
  const key = "hub-" + randomBytes(24).toString("base64url");
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ key }) + "\n", { mode: 0o600 });
  return key;
}
// All looks of one request begin with the same words, so they can go to the
// tool that has seen the earlier ones.
function sessionOf(messages) {
  const at = messages.findIndex((m) => Array.isArray(m.content));
  const start = messages.slice(0, at + 1).map((m) => {
    const text = Array.isArray(m.content)
      ? m.content.find((p) => p.type === "text")?.text
      : m.content;
    return [m.role, text];
  });
  return digest(JSON.stringify(start)).toString("hex");
}

function hub({ key, engines }) {
  const waiting = {};
  const reply = (res, status, body) => {
    if (res.headersSent) return res.end();
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const refuse = (res, status, message) =>
    reply(res, status, { error: { message } });
  async function chat(req, res) {
    let size = 0;
    const pieces = [];
    for await (const piece of req) {
      size += piece.length;
      if (size > largest) return refuse(res, 413, "Too large.");
      pieces.push(piece);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(pieces).toString("utf8"));
    } catch {
      return refuse(res, 400, "Not JSON.");
    }
    const { model, messages } = body ?? {};
    const [, id, how] = /^([a-z]+)-([a-z]+)$/.exec(model) ?? [];
    if (!Object.hasOwn(engines, id) || !ways.includes(how))
      return refuse(res, 404, "Unknown model.");
    if (!Array.isArray(messages) || !messages.length)
      return refuse(res, 400, "No messages.");
    const gone = new AbortController();
    res.on("close", () => gone.abort());
    // One request at a time for each tool.
    const before = waiting[id];
    const turn = Promise.withResolvers();
    waiting[id] = turn.promise;
    await before;
    try {
      if (gone.signal.aborted) return;
      const answer = await cli.respond(
        engines[id],
        {
          model: how,
          messages,
          tools: body.tools,
          stream: body.stream === true,
          session: sessionOf(messages),
        },
        gone.signal,
      );
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      await pipeline(Readable.fromWeb(answer.body), res);
    } finally {
      turn.resolve();
    }
  }
  return createServer(async (req, res) => {
    try {
      const [, given = ""] =
        /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
      if (!timingSafeEqual(digest(given), digest(key)))
        return refuse(res, 401, "Wrong key.");
      const { pathname } = new URL(req.url, "http://x");
      if (req.method === "GET" && pathname === "/v1/models")
        return reply(res, 200, {
          object: "list",
          data: Object.keys(engines).flatMap((id) =>
            ways.map((how) => ({ id: `${id}-${how}`, object: "model" })),
          ),
        });
      if (req.method === "POST" && pathname === "/v1/chat/completions")
        return await chat(req, res);
      refuse(res, 404, "Not found.");
    } catch (error) {
      if (!res.destroyed) refuse(res, 500, "Failed.");
      if (error?.code !== "ERR_STREAM_PREMATURE_CLOSE")
        console.error("A request failed:", error?.code ?? error?.name);
    }
  });
}

function main() {
  const { values } = parseArgs({
    options: {
      port: { type: "string", default: "47616" },
      host: { type: "string", default: "0.0.0.0" },
      config: {
        type: "string",
        default: join(homedir(), ".config", "pebble-sky", "hub.json"),
      },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help)
    return console.log(
      "pebble-sky-hub [--port 47616] [--host 0.0.0.0] [--config FILE]",
    );
  const found = cli.installed();
  if (!found.length) {
    console.error(
      "None of these is installed here: claude, agy, muse.\nInstall one, sign in to it, then start the hub again.",
    );
    process.exitCode = 1;
    return;
  }
  const key = readKey(values.config);
  const engines = Object.fromEntries(found.map((id) => [id, cli.engine(id)]));
  const server = hub({ key, engines });
  server.on("error", (error) => {
    console.error("The hub couldn’t start: " + error.message);
    process.exitCode = 1;
  });
  server.listen(Number(values.port), values.host, () => {
    const { port } = server.address();
    // Docker's own networks are no way in from another computer.
    const reachable = Object.entries(networkInterfaces())
      .filter(([name]) => !/^(docker|br-|veth|virbr)/.test(name))
      .flatMap(([, list]) => list)
      .filter((n) => n.family === "IPv4" && !n.internal)
      .map((n) => n.address);
    const here = (values.host === "0.0.0.0" ? reachable : [values.host]).map(
      (address) => `  http://${address}:${port}/v1`,
    );
    console.log(
      [
        "Pebble Sky hub is ready with " +
          found.map((id) => cli.names[id]).join(", ") +
          ".",
        "",
        "In Pebble Sky choose “Connect your own server” and enter:",
        ...here,
        "  Key: " + key,
        "",
        "Anyone with this key can use your AI plan. Keep it to yourself.",
      ].join("\n"),
    );
  });
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => process.exit(0));
}
if (require.main === module) main();
module.exports = { hub, readKey, sessionOf };
