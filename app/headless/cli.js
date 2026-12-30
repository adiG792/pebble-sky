const fs = require("node:fs");
const { parseArgs } = require("node:util");
const { createInterface } = require("node:readline");
const { defaults, takeProviderEnvironment } = require("../providers");
const { LocalCommands } = require("../commands");
const { isWorkflow } = require("../workflows");
const { numberCommand } = require("../controls/numbers");
const { desktopCommand, computerCheck } = require("../diagnostics");
const { modes } = require("../finish-check");
const { Record } = require("../record");
const showOnly = require("../show-only");
const terminalTools = require("../cli");
const { browserCommand } = require("../browser-commands");
const { languageCode, languageInstructions } = require("../languages");
const { watchMovement } = require("../input-guard");
const { needsReview } = require("../controls/guard");
const { supported } = require("./runner");
const { bindTarget, keyboard } = require("./target");
const { safeToType } = require("./remote");
const { terminalApprover, printable } = require("./approve");

// Detected in this order. `env` both selects a provider and must be set to use
// it. Providers without `env` run only when chosen with --provider.
const providers = {
  openrouter: {
    env: "OPENROUTER_API_KEY",
    Client: () => require("../openrouter").OpenRouter,
  },
  vercel: {
    env: "AI_GATEWAY_API_KEY",
    Client: () => require("../vercel").Vercel,
  },
  custom: {
    env: "PEBBLE_SKY_CUSTOM_BASE_URL",
    key: "PEBBLE_SKY_CUSTOM_API_KEY",
    Client: () => require("../vercel").CustomGateway,
    options: (env) => ({ baseUrl: env.PEBBLE_SKY_CUSTOM_BASE_URL }),
  },
  ollama: { Client: () => require("../local-vision") },
  chatgpt: { Client: () => require("../codex").Subscription },
  // The tools of a terminal, with the sign-in they already have.
  ...Object.fromEntries(
    ["claude", "agy", "muse"].map((id) => [
      id,
      { model: "quick", Client: () => require("../cli-brain").CliBrain },
    ]),
  ),
};

const usageError = (message) => Object.assign(Error(message), { exit: 2 });

function usage(table = providers) {
  return `Usage: pebble-sky-cli [--provider <id>] [--model <id>] [--json] [--slow] [request…]

Runs one request, or reads one request per line from stdin.
Progress goes to stderr and answers to stdout.

  --provider <id>  ${Object.keys(table).join(", ")}
  --model <id>     Model ID. Defaults depend on the provider.
  --json           Print NDJSON events on stdout.
  --slow           Move the pointer slowly.
  --show           Only point and explain. The AI can't click or type.
  --check <when>   Look again before saying it's done: ${modes.join(", ")}.
                   Without this, after longer tasks.
  --looks <n>      Stop a request after this many looks at the screen (20).
  --minutes <n>    Stop a request after this time.
  --record <file>  Add what was done for each request to a file.
  --doctor         Check that everything is ready, without clicking.
  -h, --help       Show this help.

Ctrl+C cancels the current request. Press it again to exit.
`;
}

function parse(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        provider: { type: "string" },
        model: { type: "string" },
        json: { type: "boolean", default: false },
        slow: { type: "boolean", default: false },
        show: { type: "boolean", default: false },
        check: { type: "string", default: "long" },
        looks: { type: "string" },
        minutes: { type: "string" },
        record: { type: "string" },
        doctor: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    throw usageError(e.message);
  }
  const { check, looks, minutes } = parsed.values;
  if (!modes.includes(check))
    throw usageError("Choose " + modes.join(", ") + " for --check.");
  const limit = (name, value, most, whole) => {
    if (value === undefined) return;
    const number = Number(value);
    if (!(number > 0 && number <= most) || (whole && !Number.isInteger(number)))
      throw usageError(`Use a number up to ${most} for --${name}.`);
    return number;
  };
  return {
    ...parsed.values,
    looks: limit("looks", looks, 200, true),
    minutes: limit("minutes", minutes, 1440),
    request: parsed.positionals.join(" ").trimStart(),
  };
}

function selectProvider(options, env = process.env, table = providers) {
  const id =
    options.provider ??
    Object.keys(table).find((name) => table[name].env && env[table[name].env]);
  if (!id) {
    const variables = Object.values(table)
      .filter((p) => p.env)
      .map((p) => (p.key ? `${p.env} (+ ${p.key})` : p.env));
    const local = Object.keys(table).filter((name) => !table[name].env);
    const error = usageError(
      "No provider configured. Set " +
        variables.join(", ") +
        ", or pass --provider " +
        local.join("|") +
        ".",
    );
    throw Object.assign(error, { unconfigured: true });
  }
  const entry = Object.hasOwn(table, id) ? table[id] : null;
  if (!entry)
    throw usageError(
      "Unknown provider " +
        id +
        ". Choose " +
        Object.keys(table).join(", ") +
        ".",
    );
  if (entry.env && !env[entry.env])
    throw usageError("Set " + entry.env + " to use " + id + ".");
  const model = options.model ?? entry.model ?? defaults[id] ?? "";
  if (id === "custom" && !model) {
    const error = usageError(
      "Pass --model with the model ID your gateway uses.",
    );
    // Only an auto-detected gateway may be ignored for local commands.
    if (options.provider === undefined && options.model === undefined)
      error.unconfigured = true;
    throw error;
  }
  return {
    id,
    model,
    key: env[entry.key ?? entry.env] || "",
    Client: entry.Client(),
    options: entry.options?.(env) ?? {},
  };
}

function defaultDriver(platform = process.platform) {
  return platform === "linux"
    ? require("../linux").linux()
    : require("../native");
}

function describe(event) {
  if (event.type === "action")
    return "Acting: " + event.steps.map((s) => s.action).join(", ");
  if (event.type === "mark")
    return (
      "Mark: " +
      event.action +
      (event.text ? " “" + event.text + "”" : "") +
      " at " +
      event.x +
      ", " +
      event.y
    );
  return event.text;
}

// Answers go to stdout, everything else to stderr. Streamed replies arrive as
// growing status text, so only the first fragment of a stream is printed.
function reporter({ json, stdout, stderr }) {
  let previous = "";
  // Status, marks and replies carry model text, so escape what a terminal
  // would interpret.
  const print = (stream, text) => stream.write(printable(text) + "\n");
  return (event) => {
    if (json) return print(stdout, JSON.stringify(event));
    if (event.type === "done") {
      previous = "";
      return print(stdout, event.text);
    }
    if (event.type === "error") {
      previous = "";
      return print(stderr, event.message);
    }
    const text = describe(event);
    const skip =
      event.type === "status" && previous && text.startsWith(previous);
    previous = event.type === "status" ? text : "";
    if (!skip) print(stderr, text);
  };
}

function createSession({
  provider,
  emit,
  slow = false,
  driver = defaultDriver(),
  createScreen = require("./capture").createScreen,
  createRunner = require("./runner").createRunner,
  approve = terminalApprover(),
  remote = safeToType,
  interval = 100,
  patience = 15000,
  show = false,
  check = "never",
  looks,
  minutes,
  record,
}) {
  // Captures can leave temporary files until their helper ends, so close()
  // waits for the ones still running.
  const pending = new Set();
  const track = (promise) => {
    pending.add(promise);
    const done = () => pending.delete(promise);
    promise.then(done, done);
    return promise;
  };
  const captured = createScreen();
  const screen = {
    ...captured,
    frame: (...args) => track(captured.frame(...args)),
    crop: (...args) => track(captured.crop(...args)),
  };
  const runner = createRunner({
    driver,
    screen,
    slow,
    onMark: (mark) => emit({ type: "mark", ...mark }),
  });
  const shortcuts = new LocalCommands();
  const language = languageCode();
  let client, current, monitor;
  // The batch of a cancelled request still unwinds. The next one waits for it.
  let acting;

  function disarm() {
    clearInterval(monitor);
    monitor = null;
  }
  function settle(request, result) {
    if (!request || request !== current) return;
    current = null;
    disarm();
    clearTimeout(request.timer);
    request.controller.abort();
    record?.end(
      result.ok ? "reply" : result.cancelled ? "stopped" : "notice",
      result.ok ? result.text : result.message,
    );
    emit(
      result.ok
        ? { type: "done", text: result.text }
        : { type: "error", message: result.message },
    );
    request.resolve(result);
  }
  function halt(message, cancelled = false) {
    const request = current;
    if (!request) return;
    client?.interrupt();
    settle(request, { ok: false, message, cancelled });
  }
  // Only watch physical input while the model decides. The runner checks it
  // during actions.
  function arm() {
    disarm();
    if (!current) return;
    const moved = watchMovement();
    let reading = false;
    const id = (monitor = setInterval(async () => {
      if (reading) return;
      reading = true;
      try {
        const point = await screen.cursor();
        if (id === monitor && (moved(point) || driver.typing()))
          halt("Paused · You took control");
      } catch (e) {
        if (id === monitor) halt(e.message);
      } finally {
        reading = false;
      }
    }, interval));
  }
  const callbacks = {
    provider: provider.id,
    model: provider.model,
    ...provider.options,
    language,
    preferences: [languageInstructions(), show && showOnly.instruction]
      .filter(Boolean)
      .join("\n"),
    checkResult: check,
    rounds: looks,
    checked: (kind) => record?.checked(kind),
    // The work is done and only gets a last look. Nothing more may happen once
    // somebody uses the computer again.
    rest() {
      disarm();
      const moved = watchMovement();
      const place = Promise.resolve(screen.cursor()).then(moved, () => {});
      return async () => {
        await place;
        return !moved(await screen.cursor()) && !driver.typing();
      };
    },
    shortcuts,
    arm,
    cancel() {
      disarm();
      current?.controller.abort();
    },
    status(text) {
      if (current && text) emit({ type: "status", text });
    },
    selected: (model) => callbacks.status("Model: " + model),
    async frame() {
      const request = current;
      if (!request) return "";
      const { signal } = request.controller;
      try {
        const image = await screen.frame(signal);
        if (request !== current) return "";
        record?.picture(provider.id === "ollama" ? null : provider.id);
        return image;
      } catch (e) {
        // A cancelled request gets nothing, as when its image comes too late.
        if (signal.aborted || request !== current) return "";
        throw e;
      }
    },
    act(steps, localOnly) {
      if (show && !localOnly && !showOnly.onlyShows(steps))
        return Promise.resolve(showOnly.refusal);
      const work = perform(steps, localOnly).then((result) => {
        record?.steps(steps);
        return result;
      });
      acting = work.catch(() => {});
      return work;
    },
    done: (text) => settle(current, { ok: true, text }),
    error(message) {
      client = null;
      if (provider.id === "chatgpt" && /Sign in with ChatGPT/.test(message))
        message += " Run codex login first.";
      settle(current, { ok: false, message });
    },
  };
  async function perform(steps, localOnly) {
    const request = current;
    if (!request) throw Error("Cancelled");
    disarm();
    if (!localOnly) shortcuts.reset();
    emit({ type: "action", steps });
    const { signal } = request.controller;
    // Same review rule as the desktop, applied to the whole batch before any
    // step runs. Built-in commands skip it there too.
    if (localOnly) return runner.act(steps, { signal });
    supported(steps);
    const review = steps.some((s) => needsReview(s));
    // Model keys that need no prompt still must reach the window they were
    // meant for. If focus moves before one, stop there instead of asking.
    if (!review) {
      if (!steps.some((s) => keyboard(s.action)))
        return runner.act(steps, { signal });
      const target = await bindTarget(steps, screen, { signal, review });
      return runner.act(target.steps, {
        signal,
        verify: target.verify,
        bounds: target.bounds,
      });
    }
    // A click or open can change where later steps land. Then the rest of
    // the batch is bound to the new screen and asked about again.
    for (let rest = steps; ;) {
      const target = await bindTarget(rest, screen, { signal });
      await approve(target.steps, signal);
      await target.ready({
        patience,
        interval,
        remote: (window) => remote(window, screen),
        onWait: () =>
          callbacks.status(
            "Allowed. Waiting until the target is visible and focused again…",
          ),
      });
      try {
        return await runner.act(target.steps, {
          signal,
          verify: target.verify,
          bounds: target.bounds,
        });
      } catch (e) {
        if (!e.retarget || signal.aborted) throw e;
        rest = target.steps.slice(target.steps.indexOf(e.retarget));
        callbacks.status(
          "The target changed after a click. Asking about the rest…",
        );
      }
    }
  }
  async function start(request, input) {
    // Match before trimming so the built-in type command keeps its payload.
    const step = shortcuts.match(input, language);
    const text = input.trimEnd();
    if (desktopCommand(text))
      return settle(request, {
        ok: false,
        message: "Type computer commands in the bar.",
      });
    // Also keeps an incomplete one out of an existing conversation.
    if (browserCommand(text))
      return settle(request, {
        ok: false,
        message: "Type browser commands in the bar.",
      });
    if (isWorkflow(text) || numberCommand(text) !== undefined) {
      return settle(request, {
        ok: false,
        message: "Workflows and numbered controls need the desktop app.",
      });
    }
    if (step) {
      const result = await callbacks.act([step], true);
      if (request !== current) return;
      shortcuts.completed(step);
      return settle(request, { ok: true, text: result || "Done" });
    }
    if (provider.missing) throw provider.missing;
    client ??= new provider.Client(provider.key, callbacks);
    const active = client;
    await active.ask(text).catch((e) => {
      // A cancelled request's late failure must not end the one after it.
      if (request === current && active === client) active.fail(e.message);
    });
  }
  return {
    get busy() {
      return !!current;
    },
    run(text) {
      return new Promise((resolve) => {
        const request = (current = {
          controller: new AbortController(),
          resolve,
        });
        record?.start(text);
        if (minutes)
          request.timer = setTimeout(
            () => request === current && halt("Paused · The time is up."),
            minutes * 60000,
          );
        Promise.resolve(acting)
          .then(() => request === current && start(request, text))
          .catch((e) =>
            settle(request, { ok: false, message: e.message, exit: e.exit }),
          );
      });
    },
    cancel: () => halt("Cancelled", true),
    close() {
      halt("Cancelled", true);
      client?.close();
      client = null;
      return Promise.allSettled(pending);
    },
  };
}

// Whether everything a request needs is there. Nothing is clicked or typed,
// and the test picture is thrown away.
async function doctor({
  settings,
  table,
  stdout,
  installed = terminalTools.installed,
  driver,
  createScreen = require("./capture").createScreen,
}) {
  let screen;
  try {
    screen = createScreen();
    driver ??= defaultDriver();
  } catch (error) {
    // Without a display there is nothing more to look at.
    stdout.write(printable("✗ Screen: " + error.message) + "\n");
    return 1;
  }
  const { signal } = new AbortController();
  // The app keeps the cause to itself. In a terminal it's the useful part, such
  // as the name of a program that has to be installed.
  const causes = {};
  const tell = (name, read) => async () => {
    try {
      return await read();
    } catch (error) {
      causes[name] = error.message;
      throw error;
    }
  };
  const focus = driver.keyboardTarget
    ? () => driver.keyboardTarget(signal)
    : driver.active && (() => driver.active());
  const rows = await computerCheck({
    signal,
    permissions: { screen: "ready", input: "ready" },
    capture: tell("Screen capture", async () => !!(await screen.frame(signal))),
    display: tell("Display", async () => ({
      bounds: await screen.bounds(),
      scaleFactor: 1,
    })),
    focus: focus && tell("Keyboard focus", focus),
    pointer: tell("Pointer", () => screen.cursor()),
    voice: "off",
  });
  const keys = Object.keys(table).filter(
    (id) => table[id].env && settings[table[id].env],
  );
  const tools = installed().filter((id) => Object.hasOwn(table, id));
  rows[rows.length - 1] = {
    name: "Your AI",
    ok: keys.length + tools.length > 0,
    detail: keys.length
      ? "Key found for " + keys.join(", ") + "."
      : tools.length
        ? "Installed: " +
          tools.join(", ") +
          ". Add --provider " +
          tools[0] +
          "."
        : "Sign in to claude, agy or muse, or set a key. See docs/cli.md.",
  };
  for (const { name, ok, skipped, detail } of rows) {
    const why = (!ok && !skipped && causes[name]) || detail;
    const mark = skipped ? "–" : ok ? "✓" : "✗";
    stdout.write(printable(`${mark} ${name}: ${why}`) + "\n");
  }
  return rows.every(({ ok, skipped }) => ok || skipped) ? 0 : 1;
}

// One request on each line, in the same shape the app keeps.
function recordTo(file, stderr) {
  const record = new Record();
  const end = record.end.bind(record);
  record.end = (...args) => {
    const entry = end(...args);
    if (!entry) return;
    try {
      fs.appendFileSync(file, JSON.stringify(entry) + "\n", { mode: 0o600 });
    } catch (error) {
      stderr.write(
        printable("Couldn’t write the record. " + error.code) + "\n",
      );
    }
  };
  return record;
}

async function main({
  argv = process.argv.slice(2),
  env = process.env,
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
  signals = process,
  providers: table = providers,
  ...deps
} = {}) {
  // Read provider settings once, as the app does. Input helpers and launched
  // apps inherit what is left, and none of them needs a key.
  const settings = takeProviderEnvironment(env);
  let options, provider;
  try {
    options = parse(argv);
  } catch (e) {
    stderr.write(e.message + "\nRun pebble-sky-cli --help for usage.\n");
    return 2;
  }
  if (options.help) {
    stdout.write(usage(table));
    return 0;
  }
  if (options.doctor) return doctor({ settings, table, stdout, ...deps });
  const emit = reporter({ json: options.json, stdout, stderr });
  try {
    provider = selectProvider(options, settings, table);
  } catch (e) {
    // Built-in commands need no model, so only a request that does fails.
    if (!e.unconfigured) {
      emit({ type: "error", message: e.message });
      return e.exit ?? 1;
    }
    provider = { missing: e };
  }
  const { approve = terminalApprover() } = deps;
  let session, input;
  try {
    session = createSession({
      provider,
      emit,
      slow: options.slow,
      show: options.show,
      check: options.check,
      looks: options.looks,
      minutes: options.minutes,
      record: options.record && recordTo(options.record, stderr),
      ...deps,
      // When stdin is the terminal too, don't let it read the answer.
      async approve(...args) {
        const reading = input && !input.closed;
        if (reading) input.pause();
        try {
          return await approve(...args);
        } finally {
          if (reading && !input.closed) input.resume();
        }
      },
    });
  } catch (e) {
    stderr.write(e.message + "\n");
    return 1;
  }
  const oneShot = !!options.request;
  input = oneShot
    ? null
    : createInterface({ input: stdin, terminal: false, crlfDelay: Infinity });
  let code = 0,
    exiting = false,
    cancelledAt = -Infinity;
  // A second press exits, even when the next queued request has started.
  const interrupt = () => {
    if (session.busy && Date.now() - cancelledAt > 2000) {
      cancelledAt = Date.now();
      session.cancel();
      return;
    }
    exiting = true;
    session.cancel();
    input?.close();
  };
  signals.on("SIGINT", interrupt);
  try {
    for await (const line of input ?? [options.request]) {
      if (exiting) break;
      const text = line.trimStart();
      if (!text) continue;
      const result = await session.run(text);
      if (!result.ok)
        code = result.exit ?? (result.cancelled && oneShot ? 130 : 1);
    }
  } finally {
    // A second Ctrl+C during cleanup must not kill the process before it.
    await session.close();
    signals.off("SIGINT", interrupt);
  }
  return exiting ? 130 : code;
}

module.exports = { main, parse, selectProvider, createSession, providers };
