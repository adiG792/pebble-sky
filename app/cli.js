// The AI tools people already have in their terminal: Claude Code, Antigravity
// (agy) and Muse Code. Each uses its own sign-in, so Pebble never sees a key.
// None of them may use a tool of its own here. They only say what to do next,
// and Pebble checks every step like the steps of any other AI.
//
// What makes it quick: a tool that has started already, and has read its
// instructions, waits for each request. A request stays with the tool that
// began it, so each further look sends one new picture and nothing else.
const { spawn, spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { homedir, tmpdir } = require("node:os");
const { join, delimiter } = require("node:path");
const fs = require("node:fs");

const windows = process.platform === "win32";
const patience = 45000;
const keep = 10 * 60000;
const names = { claude: "Claude", agy: "Antigravity", muse: "Muse" };
const packages = { claude: ["@anthropic-ai", "claude-code"] };
const overrides = {
  claude: "PEBBLE_SKY_CLAUDE",
  agy: "PEBBLE_SKY_AGY",
  muse: "PEBBLE_SKY_MUSE",
};
const isCli = (id) => Object.hasOwn(names, id);

// Why an answer didn't come: "missing", "key", "busy", "slow", "refused" or
// "broken". The details stay here, because they can quote what was asked.
class Down extends Error {
  constructor(why, detail = "") {
    super(detail || why);
    this.why = why;
  }
}
function reasonFor(text) {
  const said = String(text).toLowerCase();
  if (/log ?in|sign(?:ed)? ?in|authenticat|credential|unauthorized/.test(said))
    return "key";
  if (/limit|quota|exhausted|too many requests|\b429\b/.test(said))
    return "busy";
  return "broken";
}

const isFile = (file) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
};
// An app opened from Finder or the Start menu doesn't get the PATH of a
// terminal, so look where the installers put things as well.
function folders(env = process.env) {
  const home = homedir();
  const local = env.LOCALAPPDATA || join(home, "AppData", "Local");
  return [
    join(home, ".local", "bin"),
    ...(windows
      ? [
          join(local, "agy", "bin"),
          join(local, "Programs", "muse"),
          join(local, "Microsoft", "WinGet", "Links"),
          join(env.APPDATA || join(home, "AppData", "Roaming"), "npm"),
        ]
      : [
          "/opt/homebrew/bin",
          "/usr/local/bin",
          join(home, ".claude", "local"),
          join(home, ".npm-global", "bin"),
          join(home, ".bun", "bin"),
          join(home, ".volta", "bin"),
        ]),
    ...(env.PATH || env.Path || "").split(delimiter),
  ].filter(Boolean);
}
// npm puts a script in front of the program on Windows, and Node can't start
// scripts safely. The program itself is named in its package.
function behindScript(dir, id) {
  if (!packages[id]) return null;
  const root = join(dir, "node_modules", ...packages[id]);
  try {
    const { bin } = JSON.parse(
      fs.readFileSync(join(root, "package.json"), "utf8"),
    );
    const file = join(root, typeof bin === "string" ? bin : bin[id]);
    if (!isFile(file)) return null;
    return /\.[cm]?js$/.test(file) ? ["node.exe", [file]] : [file, []];
  } catch {
    return null;
  }
}
// The program and its first arguments, or null if this computer has none.
function find(id, env = process.env) {
  const own = env[overrides[id]];
  if (own) return isFile(own) ? [own, []] : null;
  for (const dir of folders(env)) {
    if (!windows) {
      const file = join(dir, id);
      if (isFile(file)) return [file, []];
      continue;
    }
    if (isFile(join(dir, id + ".exe"))) return [join(dir, id + ".exe"), []];
    const real = behindScript(dir, id);
    if (real) return real;
    if (id === "muse" && isFile(join(dir, "muse.cmd")))
      return [join(dir, "muse.cmd"), []];
  }
  return null;
}
const installed = () => Object.keys(names).filter((id) => find(id));

// Without keys, or the tools would bill those and not the plan.
const keys = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "META_API_KEY",
  "CLAUDECODE",
];
function environment() {
  const env = { ...process.env };
  for (const name of Object.keys(env))
    if (keys.includes(name.toUpperCase())) delete env[name];
  // A tool that npm installed needs to find node.
  const path = Object.keys(env).find((k) => k.toUpperCase() === "PATH");
  env[path || "PATH"] = [...new Set(folders())].join(delimiter);
  // Otherwise every turn ends with two seconds of housekeeping.
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  return env;
}

const form = (what, schema) => `

# How to reply
Reply in exactly one of these two ways:
1. To act on the computer, write one JSON object and nothing else, no words around it and no code fence:
{"steps":[{"action":"click","x":512,"y":88,"effect":"none"}]}
This is the desktop call. ${what}
Its form, as a JSON schema: ${schema}
2. When the request is finished, or it is a question, answer the person in a sentence or two of plain text, without JSON.`;

function instructions(messages, tools) {
  const said = messages
    .filter((m) => m.role === "system")
    .map((m) => String(m.content ?? ""))
    .join("\n");
  const tool = tools?.[0]?.function;
  if (!tool) return said;
  return (
    said + form(tool.description ?? "", JSON.stringify(tool.parameters ?? {}))
  );
}
const picture =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
// What one message holds, as the blocks that Claude takes.
function parts(content) {
  if (typeof content === "string")
    return content.trim() ? [{ type: "text", text: content }] : [];
  const out = [];
  for (const part of content ?? []) {
    if (part.type === "text" && String(part.text ?? "").trim())
      out.push({ type: "text", text: String(part.text) });
    else if (part.type === "image_url") {
      const [, type, data] = picture.exec(part.image_url?.url ?? "") ?? [];
      if (!data) throw new Down("broken", "A picture has to come along.");
      out.push({
        type: "image",
        source: { type: "base64", media_type: type, data },
      });
    }
  }
  return out;
}
const texts = (content) => parts(content).filter((p) => p.type === "text");
// Everything so far in one message: earlier turns in words, and the newest one
// with its picture.
function whole(talk) {
  const who = { assistant: "You", tool: "Result" };
  const said = talk.slice(0, -1).flatMap((m) => {
    const words =
      texts(m.content)
        .map((p) => p.text)
        .join(" ") ||
      (m.tool_calls ?? []).map((c) => c.function?.arguments).join(" ");
    return words ? [`${who[m.role] ?? "Them"}: ${words}`] : [];
  });
  const now = parts(talk.at(-1).content);
  if (said.length)
    now.unshift({
      type: "text",
      text: "Before this:\n" + said.join("\n") + "\n\nNow:",
    });
  return now;
}
// What a tool that has seen this many messages doesn't know yet. Null if it
// can't go on from there.
function news(talk, seen) {
  // The same question again, with a remark about what was wrong with the reply.
  if (talk.length === seen - 1) {
    const words = texts(talk.at(-1).content).slice(-1);
    return words.length ? words : null;
  }
  if (talk.length <= seen) return null;
  const out = talk.slice(seen).flatMap((m) => {
    if (m.role === "tool")
      return texts(m.content).map((p) => ({
        type: "text",
        text: "Result: " + p.text,
      }));
    return m.role === "user" ? parts(m.content) : [];
  });
  return out.length ? out : null;
}
// The first JSON object in the text, up to the brace that closes it.
function firstObject(text) {
  let depth = 0,
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) return text.slice(0, i + 1);
  }
  return text;
}
// The steps in a reply, or null if it is an answer in words.
function stepsIn(text) {
  const at = text.search(/\{\s*"steps"\s*:/);
  return at < 0 ? null : firstObject(text.slice(at));
}

// One started program, read line by line.
class Program {
  constructor([program, first], args, cwd) {
    const script = /\.cmd$/i.test(program);
    const all = [...first, ...args];
    // Only Muse can come as a script, and it gets fixed words and paths.
    this.child = script
      ? spawn(
          `"${program}"`,
          all.map((a) => `"${a}"`),
          {
            cwd,
            env: environment(),
            shell: true,
            windowsHide: true,
          },
        )
      : spawn(program, all, { cwd, env: environment(), windowsHide: true });
    this.script = script;
    this.lines = [];
    this.errors = "";
    this.rest = "";
    this.alive = true;
    // A picture or a word can be split between two pieces of output.
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", (data) => {
      const lines = (this.rest + data).split("\n");
      this.rest = lines.pop();
      this.lines.push(...lines);
      this.wake?.();
    });
    this.child.stderr.on("data", (data) => {
      this.errors = (this.errors + data).slice(-4000);
    });
    const ended = () => {
      this.alive = false;
      programs.delete(this);
      if (this.rest) this.lines.push(this.rest);
      this.rest = "";
      this.wake?.();
    };
    this.child.on("error", ended);
    this.child.on("close", ended);
    this.child.stdin.on("error", () => {});
    programs.add(this);
  }
  write(value) {
    this.child.stdin.write(JSON.stringify(value) + "\n");
  }
  // The next event. Null once the program has ended.
  async next(signal) {
    for (;;) {
      if (signal?.aborted) throw new Down("refused");
      while (this.lines.length) {
        try {
          const event = JSON.parse(this.lines.shift());
          if (event && typeof event === "object") return event;
        } catch {
          // Something that isn't meant for us.
        }
      }
      if (!this.alive) return null;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Down("slow")),
          this.patience ?? patience,
        );
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", done);
          this.wake = null;
          resolve();
        };
        this.wake = done;
        signal?.addEventListener("abort", done, { once: true });
      });
    }
  }
  kill() {
    if (!this.alive) return;
    if (this.script)
      spawnSync("taskkill", ["/pid", String(this.child.pid), "/t", "/f"], {
        windowsHide: true,
      });
    else this.child.kill("SIGKILL");
  }
}
const programs = new Set();
process.on("exit", () => {
  leaving = true;
  for (const program of programs) program.kill();
  closeAll();
});

// Windows keeps the folder of a program until that program has really ended,
// which can be a moment after it was told to.
function removeFolder(folder) {
  try {
    fs.rmSync(folder, { recursive: true, force: true });
  } catch {
    const again = { recursive: true, force: true, maxRetries: 10 };
    if (leaving)
      try {
        fs.rmSync(folder, { ...again, retryDelay: 50 });
      } catch {
        // Its files are gone. Only the empty folder stays.
      }
    else fs.rm(folder, { ...again, retryDelay: 200 }, () => {});
  }
}
let leaving = false;

class Engine {
  constructor(id, { command, wait } = {}) {
    this.id = id;
    this.own = command;
    this.wait = wait;
  }
  start(args) {
    const command = this.own ?? find(this.id);
    if (!command) throw new Down("missing");
    const program = new Program(command, args, this.folder());
    program.patience = this.wait;
    return program;
  }
  // Only this person can read it. Screens and instructions wait here for a tool
  // that takes files, and leave with the request.
  folder() {
    if (!this.place || !fs.existsSync(this.place))
      this.place = fs.mkdtempSync(join(tmpdir(), "pebble-sky-"));
    return this.place;
  }
  file(name, data) {
    const file = join(this.folder(), randomUUID() + name);
    fs.writeFileSync(file, data, { mode: 0o600 });
    return file;
  }
  // Puts the pictures in files. The words go with them.
  unpack(blocks) {
    const shots = [];
    const words = [];
    for (const block of blocks) {
      if (block.type === "text") words.push(block.text);
      else {
        const { media_type: type, data } = block.source;
        shots.push(
          this.file("." + type.split("/")[1], Buffer.from(data, "base64")),
        );
      }
    }
    return { shots, words };
  }
  // Nobody asked for a while: give the memory back.
  stay() {
    clearTimeout(this.goodbye);
    this.goodbye = setTimeout(() => this.close(), keep);
    this.goodbye.unref?.();
  }
  warm() {}
  close() {
    clearTimeout(this.goodbye);
    if (this.place) removeFolder(this.place);
    this.place = null;
  }
}

const claudeModels = {
  quick: ["sonnet", "low"],
  careful: ["opus", "low"],
};
class Claude extends Engine {
  open(system, how) {
    const [model, effort] = claudeModels[how] ?? [how, "low"];
    // As a file, because Windows allows only so many characters in a command.
    const file = this.file(".txt", system);
    const program = this.start([
      "-p",
      ...["--model", model, "--effort", effort],
      ...["--tools", "", "--strict-mcp-config", "--setting-sources", ""],
      ...["--no-session-persistence", "--input-format", "stream-json"],
      ...["--output-format", "stream-json", "--verbose"],
      ...["--include-partial-messages", "--system-prompt-file", file],
    ]);
    program.key = how + "\n" + system;
    program.child.on("close", () => fs.rmSync(file, { force: true }));
    return program;
  }
  warm(system, how) {
    this.stay();
    if (this.spare?.alive && this.spare.key === how + "\n" + system) return;
    this.spare?.kill();
    this.spare = this.open(system, how);
  }
  take(system, how) {
    const { spare } = this;
    if (!spare?.alive || spare.key !== how + "\n" + system) return null;
    this.spare = null;
    return spare;
  }
  async *answer({ session, how, system, talk, signal }) {
    this.stay();
    let tool = this.live;
    this.live = null;
    let next =
      tool?.alive &&
      session &&
      tool.session === session &&
      tool.key === how + "\n" + system &&
      news(talk, tool.seen);
    if (!next) {
      tool?.kill();
      tool = null;
      next = whole(talk);
    }
    for (;;) {
      let fresh = false;
      tool ??= this.take(system, how);
      if (!tool) {
        tool = this.open(system, how);
        fresh = true;
      }
      let spoke = false,
        finished = false;
      try {
        tool.write({
          type: "user",
          message: { role: "user", content: next },
        });
        for (let event; (event = await tool.next(signal));) {
          const delta = event.type === "stream_event" && event.event?.delta;
          if (delta?.type === "text_delta" && delta.text) {
            spoke = true;
            yield delta.text;
          }
          if (event.type !== "result") continue;
          if (event.is_error)
            throw new Down(reasonFor(event.result), String(event.result));
          // An older version may not send its words as they come.
          if (!spoke && event.result) {
            spoke = true;
            yield String(event.result);
          }
          finished = true;
          break;
        }
      } finally {
        if (finished && spoke) {
          tool.session = session;
          tool.seen = talk.length + 1; // with its own reply
          this.live?.kill();
          this.live = tool;
        } else tool.kill();
      }
      if (finished && spoke) break;
      if (spoke || fresh)
        throw new Down(reasonFor(tool.errors), tool.errors || "It stopped.");
      // Only the one that waited was broken.
      tool = null;
      next = whole(talk);
    }
    this.warm(system, how);
  }
  close() {
    this.spare?.kill();
    this.live?.kill();
    this.spare = this.live = null;
    super.close();
  }
}

const agyEffort = { quick: "low", careful: "high" };
// It takes no pictures, only files that it may read. That costs it one more
// step. It also takes seconds to start, so one waits.
class Agy extends Engine {
  open(how) {
    const folder = this.folder();
    // Its rules have no drive letter, and slashes like everywhere else.
    const allowed = windows
      ? folder.replace(/^[a-z]:/i, "").replaceAll("\\", "/")
      : folder;
    const known = Object.hasOwn(agyEffort, how);
    const program = this.start([
      ...["--input-format", "stream-json", "--output-format", "stream-json"],
      ...["--add-dir", folder, "--no-server"],
      ...["--model", known ? "gemini-helium" : how],
      ...["--effort", agyEffort[how] ?? "low"],
      "--settings",
      JSON.stringify({
        permissions: {
          allow: [`read_file(${allowed}/*)`],
          deny: [
            "command(*)",
            "write_file(*)",
            "edit_file(*)",
            "search_web(*)",
          ],
        },
      }),
    ]);
    program.how = how;
    program.turns = 0;
    return program;
  }
  warm(_, how) {
    this.stay();
    const { tool } = this;
    if (tool?.alive && tool.how === how && tool.turns < 8) return;
    tool?.kill();
    this.tool = this.open(how);
  }
  async *answer({ how, system, talk, signal }) {
    this.warm(system, how);
    const { tool } = this;
    const { shots, words } = this.unpack(whole(talk));
    let said = "",
      finished = false;
    try {
      tool.write({
        event: "user",
        message: {
          content: [
            "This is a new request. Forget the ones before it.",
            system,
            "",
            ...words,
            ...shots.map(
              (shot) =>
                `The screen is in ${shot}. Look at it with read_file first. That is the only tool you may use.`,
            ),
          ].join("\n"),
        },
      });
      for (let event; (event = await tool.next(signal));) {
        const step = event.event === "step_update" && event.step_update;
        if (step?.step_type === "agent_response") said += step.text_delta ?? "";
        if (event.event !== "result") continue;
        const { status, error, response } = event.result ?? {};
        if (status !== "SUCCESS")
          throw new Down(reasonFor(error), String(error));
        said = said.trim() || String(response ?? "").trim();
        finished = true;
        break;
      }
      if (!said || !finished)
        throw new Down(reasonFor(tool.errors), tool.errors || "No answer.");
      tool.turns++;
    } finally {
      for (const shot of shots) fs.rmSync(shot, { force: true });
      if (!finished) tool.kill(); // it would go on with the old request
    }
    yield said;
    this.warm(system, how);
  }
  close() {
    this.tool?.kill();
    this.tool = null;
    super.close();
  }
}

const museEffort = { quick: "low", careful: "high" };
// One start for each look. It has no way to wait for a request, but it starts
// in less than a second. The empty preset has no tools at all.
class Muse extends Engine {
  async *answer({ how, system, talk, signal }) {
    this.stay();
    const { shots, words } = this.unpack(whole(talk));
    const file = this.file(".txt", system + "\n\n" + words.join("\n"));
    const known = Object.hasOwn(museEffort, how);
    let tool,
      spoke = false,
      finished = false;
    try {
      tool = this.start([
        ...["exec", "--json", "--preset", "empty", "--no-session-log"],
        ...["--disable-shell", "--disable-write", "--disable-web-tools"],
        ...["--disable-reminders", "--disable-request-user-input"],
        ...["--no-foreign-personal-context", "--approval-mode", "never"],
        ...["--reasoning-effort", museEffort[how] ?? "low"],
        ...(known ? [] : ["--model", how]),
        ...["--workspace", this.folder(), "--prompt-file", file],
        ...shots.flatMap((shot) => ["--image", shot]),
      ]);
      tool.child.stdin.end();
      for (let event; (event = await tool.next(signal));) {
        const { payload_type: type, payload = {} } = event;
        if (type === "run.output.delta" && payload.text) {
          spoke = true;
          yield String(payload.text);
        }
        if (!type?.startsWith("run.terminal.")) continue;
        if (payload.terminal !== "completed")
          throw new Down(reasonFor(payload.reason), String(payload.reason));
        if (!spoke && payload.text) {
          spoke = true;
          yield String(payload.text);
        }
        finished = true;
        break;
      }
      if (!finished || !spoke)
        throw new Down(reasonFor(tool.errors), tool.errors || "No answer.");
    } finally {
      tool?.kill();
      for (const used of [file, ...shots]) fs.rmSync(used, { force: true });
    }
  }
}

const kinds = { claude: Claude, agy: Agy, muse: Muse };
const engines = {};
// One for each tool, so a warm one outlives the connection that warmed it.
const engine = (id) => (engines[id] ??= new kinds[id](id));
function closeAll() {
  for (const id of Object.keys(engines)) {
    engines[id].close();
    delete engines[id];
  }
}

const statuses = { missing: 404, key: 424, busy: 429, refused: 409, slow: 504 };
// Answers a request in the chat-completions shape, like a server would.
async function respond(engine, body, signal) {
  const failed = (error) =>
    Response.json(
      { error: { message: error.why ?? "broken" } },
      { status: statuses[error.why] ?? 503 },
    );
  let pieces, first;
  try {
    const { messages, tools, model: how = "quick", session, warm } = body;
    const system = instructions(messages, tools);
    if (warm) {
      engine.warm(system, how);
      return Response.json({ ok: true });
    }
    const talk = messages.filter((m) => m.role !== "system");
    if (!talk.length || !whole(talk).length) throw new Down("broken");
    pieces = engine.answer({ session, how, system, talk, signal });
    first = await pieces.next();
    if (first.done) throw new Down("broken");
  } catch (error) {
    return failed(error);
  }
  const id = "sky-" + randomUUID();
  const chunk = (delta, finish = null) =>
    "data: " +
    JSON.stringify({
      id,
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason: finish }],
    }) +
    "\n\n";
  const call = (steps) => ({
    id: "call_" + randomUUID(),
    type: "function",
    function: { name: "desktop", arguments: steps },
  });
  const plans = body.tools?.length > 0;
  if (!body.stream) {
    let text = first.value;
    try {
      for await (const piece of pieces) text += piece;
    } catch (error) {
      return failed(error);
    }
    const steps = plans ? stepsIn(text) : null;
    const message = steps
      ? { role: "assistant", content: null, tool_calls: [call(steps)] }
      : { role: "assistant", content: text.trim() };
    return Response.json({
      id,
      object: "chat.completion",
      choices: [
        { index: 0, message, finish_reason: steps ? "tool_calls" : "stop" },
      ],
    });
  }
  async function* events() {
    let text = "",
      told = 0,
      piece = first;
    try {
      for (; !piece.done; piece = await pieces.next()) {
        text += piece.value;
        // Words go out as they come. What could be the start of steps waits
        // until it is whole.
        const at = plans ? text.search(/[{`]/) : -1;
        const stop = at < 0 ? text.length : at;
        if (stop > told && text.slice(0, stop).trim()) {
          yield chunk({ content: text.slice(told, stop) });
          told = stop;
        }
      }
    } catch (error) {
      yield `data: ${JSON.stringify({ error: { message: error.why ?? "broken" } })}\n\n`;
      return;
    }
    const steps = plans ? stepsIn(text) : null;
    if (steps) {
      yield chunk({ tool_calls: [{ index: 0, ...call(steps) }] }, "tool_calls");
    } else {
      if (told < text.length) yield chunk({ content: text.slice(told) });
      yield chunk({}, "stop");
    }
    yield "data: [DONE]\n\n";
  }
  const coded = events();
  const stream = new ReadableStream({
    async pull(controller) {
      const { value, done } = await coded.next();
      if (done) controller.close();
      else controller.enqueue(new TextEncoder().encode(value));
    },
    cancel: () => pieces.return?.(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    },
  });
}

module.exports = {
  names,
  isCli,
  find,
  installed,
  engine,
  closeAll,
  respond,
  whole,
  news,
  stepsIn,
  reasonFor,
  Down,
  Claude,
  Agy,
  Muse,
};
