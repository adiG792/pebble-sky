const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {
  listensOnOpen,
  saveConfig,
  readKey,
  modelSettings,
  availableKey,
  credentials,
  routerModels,
  codexModels,
} = require("../app/providers");
const {
  permissions,
  requestMicrophone,
  hearsPlayback,
  OldAccess,
} = require("../app/permissions");
const { Visibility } = require("../app/visibility");
const { OpenRouter } = require("../app/openrouter");
test("Gemini 4 defaults respect explicit model choices and provider credentials", () => {
  const env = { GEMINI_API_KEY: "google", AI_GATEWAY_API_KEY: "gateway" };
  assert.equal(availableKey({}, env), "gemini");
  assert.equal(availableKey({}, { AI_GATEWAY_API_KEY: "only" }), "vercel");
  assert.equal(availableKey({}, {}), undefined);
  assert.equal(availableKey({ geminiSecret: "saved" }, {}), "gemini");
  const models = modelSettings({}, {});
  assert.equal(models.gemini, "gemini-4-live");
  assert.equal(models.vercel, "openai/gpt-6.1-terra");
  assert.equal(models.openrouter, "openai/gpt-6.1-terra");
  const saved = {
    vercel: "openai/gpt-5.4-mini",
    gemini: "gemini-3.8-live",
    openrouter: "google/gemini-3.5-flash",
  };
  assert.deepEqual(modelSettings({ models: saved }, env), {
    ...models,
    ...saved,
  });
});
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};
const sample = {
  provider: "api",
  key: "openai-test",
  preferences: "",
  model: "gpt-realtime",
  autoListen: true,
};
test("ChatGPT local voice is opt-in and survives switching providers", () => {
  const prefs = { provider: "chatgpt", model: "mock", preferences: "" };
  const initial = saveConfig({}, prefs, storage, {});
  assert.equal(initial.localVoice, false);
  const enabled = saveConfig(
    initial,
    { ...prefs, localVoice: true },
    storage,
    {},
  );
  const switched = saveConfig(
    enabled,
    { ...sample, localVoice: false },
    storage,
    {},
  );
  assert.equal(saveConfig(switched, prefs, storage, {}).localVoice, true);
  assert.equal(
    saveConfig(switched, { ...prefs, localVoice: false }, storage, {})
      .localVoice,
    false,
  );
});
test("Pebble listens when it opens, unless sound would leave the computer", () => {
  const here = { voiceHere: true, direct: false };
  assert.equal(listensOnOpen({}, here), true);
  // A live conversation also sends the screen, so that stays a choice.
  assert.equal(listensOnOpen({}, { ...here, direct: true }), false);
  assert.equal(
    listensOnOpen({ autoListen: true }, { ...here, direct: true }),
    true,
  );
  // Without a speech program here, opening the bar would only show a problem.
  assert.equal(listensOnOpen({}, { ...here, voiceHere: false }), false);
  assert.equal(listensOnOpen({ autoListen: false }, here), false);
  assert.equal(listensOnOpen({ voice: false }, here), false);
  assert.equal(listensOnOpen({ voice: false, autoListen: true }, here), false);
  // Saving an AI must not turn “never chosen” into a no.
  const prefs = { provider: "chatgpt", model: "mock", preferences: "" };
  const first = saveConfig({}, prefs, storage, {});
  assert.equal(listensOnOpen(first, here), true);
  const off = saveConfig(first, { ...prefs, autoListen: false }, storage, {});
  assert.equal(listensOnOpen(off, here), false);
});
test("provider secrets, overrides and model selections stay independent", () => {
  const a = saveConfig({}, sample, storage, {});
  const b = saveConfig(
    a,
    {
      ...sample,
      provider: "openrouter",
      key: "sk-or-test",
      model: "google/example",
    },
    storage,
    {},
  );
  assert.equal(readKey("api", b, storage, {}), "openai-test");
  assert.equal(
    readKey("openrouter", b, storage, { OPENAI_API_KEY: "other" }),
    "sk-or-test",
  );
  assert.equal(readKey("chatgpt", b, storage, {}), null);
  assert.equal(modelSettings(b).api, "gpt-realtime");
  assert.equal(modelSettings(b).openrouter, "google/example");
  assert(!JSON.stringify(credentials(b, {})).includes("sk-or-test"));
  const c = saveConfig(b, { ...sample, remove: true, key: "" }, storage, {});
  assert.equal(c.autoListen, false);
  assert.equal(readKey("openrouter", c, storage, {}), "sk-or-test");
  assert.equal(readKey("api", c, storage, {}), "");
});
test("block key mixups and insecure key storage", () => {
  assert.throws(
    () => saveConfig({}, { ...sample, key: "sk-or-invalid" }, storage, {}),
    /OpenRouter/,
  );
  assert.throws(
    () => saveConfig({}, { ...sample, provider: "openrouter" }, storage, {}),
    /OpenRouter/,
  );
  assert.throws(
    () =>
      saveConfig(
        {},
        sample,
        { ...storage, getSelectedStorageBackend: () => "basic_text" },
        {},
      ),
    /key store/,
  );
  assert.throws(
    () => saveConfig({}, { ...sample, key: "" }, storage, {}),
    /OpenAI/,
  );
});
test("catalogs prefer voice, require vision, and exclude batch-only or tool-less routes", () => {
  const router = (id) => ({
    id,
    architecture: { input_modalities: ["audio", "image"] },
    supported_parameters: ["tools"],
  });
  assert.deepEqual(
    routerModels([
      null,
      router(null),
      router("bad id"),
      { ...router("wrong-input"), architecture: { input_modalities: "image" } },
      { ...router("wrong-tools"), supported_parameters: "tools" },
      router("abc"),
      { ...router("broken"), supported_parameters: {} },
      router("abc:batch"),
      { ...router("bad"), supported_parameters: [] },
    ]),
    [{ id: "abc", audio: true }],
  );
  const list = codexModels([
    { model: "a", inputModalities: ["image"], isDefault: true },
    { model: "b", inputModalities: ["audio", "image"] },
    { model: "c", inputModalities: ["text"] },
  ]);
  assert.deepEqual(
    list.map((m) => m.id),
    ["b", "a"],
  );
});
test("permission checks represent the active OS and missing Omarchy tools", () => {
  const mac = permissions("darwin", {
    isTrustedAccessibilityClient: () => false,
    getMediaAccessStatus: (k) => (k === "screen" ? "granted" : "denied"),
  });
  assert.deepEqual(
    [mac.input, mac.screen, mac.mic],
    ["allow", "ready", "settings"],
  );
  // Windows never asks about the microphone, but its switch can be off.
  for (const [status, mic] of [
    ["granted", "test"],
    ["not-determined", "test"],
    ["denied", "settings"],
    ["restricted", "restricted"],
  ]) {
    const win = permissions("win32", { getMediaAccessStatus: () => status });
    assert.deepEqual([win.input, win.screen, win.mic], ["ready", "test", mic]);
  }
  assert.match(
    permissions("linux", null, true, {}, (bin) => bin !== "wlrctl").detail,
    /wlrctl/,
  );
  assert.equal(
    permissions(
      "linux",
      null,
      false,
      { WAYLAND_DISPLAY: "wayland-1" },
      () => true,
    ).input,
    "help",
  );
});
test("a covered target parks the bar once and restores it without taking focus", () => {
  let visible = true,
    restored = 0;
  const bar = {
    getBounds: () => ({ x: 10, y: 10, width: 100, height: 40 }),
    isFocused: () => false,
    isVisible: () => visible,
    hide: () => (visible = false),
    showInactive: () => {
      visible = true;
      restored++;
    },
    isDestroyed: () => false,
  };
  const v = new Visibility(bar);
  assert(!v.park({ x: 110, y: 10 }));
  assert(v.park({ x: 10, y: 10 }));
  assert(!visible);
  assert(!v.park());
  v.restore();
  v.restore();
  assert.equal(restored, 1);
  visible = false;
  v.park();
  v.restore();
  assert(!visible);
});
test("OpenRouter voice, vision, action feedback and text use the selected model", async () => {
  const calls = [],
    events = [];
  const mock = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer demo");
    const body = JSON.parse(options.body);
    calls.push(body);
    const message =
      calls.length === 1
        ? {
            role: "assistant",
            tool_calls: [
              {
                id: "test",
                function: {
                  name: "desktop",
                  arguments: JSON.stringify({
                    steps: [{ action: "scroll", effect: "none", dy: 50 }],
                  }),
                },
              },
            ],
          }
        : { role: "assistant", content: "Finished" };
    return { ok: true, json: async () => ({ choices: [{ message }] }) };
  };
  const bot = new OpenRouter(
    "demo",
    {
      model: "vision",
      preferences: "",
      audioEnabled: true,
      frame: async () => "data:image/jpeg;base64,AA==",
      act: async (steps) => {
        events.push(steps);
      },
      done: (t) => events.push(t),
      error: assert.fail,
      status() {},
      arm() {},
    },
    mock,
  );
  await bot.voiceReady();
  await bot.ask(null, "data:audio/wav;base64,AAA=");
  assert.equal(calls[0].model, "vision");
  assert.equal(calls[0].messages.at(-1).content[0].input_audio.data, "AAA=");
  assert.equal(calls[0].messages.at(-1).content[1].type, "image_url");
  assert.equal(calls[1].messages.at(-2).tool_call_id, "test");
  assert.deepEqual(events, [
    [{ action: "scroll", effect: "none", dy: 50 }],
    "Finished",
  ]);
  assert(!JSON.stringify(bot.history).includes("base64"));
});
test("the bar stays until the speech is submitted, however often the speaker pauses", () => {
  const { Speech } = require("../app/speech");
  const events = [];
  const speech = new Speech(
    () => events.push("start"),
    () => events.push("submit"),
    () => events.push("prepare"),
  );
  const push = (count, level) => {
    for (let i = 0; i < count; i++) speech.push(Buffer.alloc(960, level));
  };
  push(12, 40);
  push(17, 0);
  assert.deepEqual(events, ["start"]);
  push(5, 40);
  push(59, 0);
  assert.deepEqual(events, ["start"]);
  push(1, 0);
  assert.deepEqual(events, ["start", "prepare", "submit"]);
});

test("macOS requests the microphone once and respects each permission state", async () => {
  const prompts = [];
  const settings = [];
  let status = "not-determined";
  const system = {
    getMediaAccessStatus(name) {
      assert.equal(name, "microphone");
      return status;
    },
    async askForMediaAccess(name) {
      prompts.push(name);
      return status === "not-determined";
    },
  };
  const open = () => settings.push("open");
  await requestMicrophone(system, open);
  status = "granted";
  await requestMicrophone(system, open);
  status = "restricted";
  await assert.rejects(requestMicrophone(system, open), /restricted/);
  status = "denied";
  await assert.rejects(requestMicrophone(system), /Privacy & Security/);
  assert.deepEqual(settings, []);
  await assert.rejects(requestMicrophone(system, open), /Microphone/);
  assert.deepEqual(settings, ["open"]);
  assert.deepEqual(prompts, ["microphone"]);
});

test("declining the native prompt does not bounce the user into Settings", async () => {
  const system = {
    getMediaAccessStatus: () => "not-determined",
    askForMediaAccess: async () => false,
  };
  await assert.rejects(
    requestMicrophone(system, assert.fail),
    /Privacy & Security/,
  );
});

test("Mac builds explain the microphone and don't need an Apple certificate", () => {
  const { mac } = require("../package.json").build;
  assert.ok(mac.extendInfo.NSMicrophoneUsageDescription);
  // Without it, macOS refuses the sound of other apps and never asks.
  assert.match(mac.extendInfo.NSAudioCaptureUsageDescription, /never saved/);
  // "-" signs on the building computer. The hardened runtime would then need
  // an audio-input entitlement, and refuse the servers that ship beside the app.
  assert.equal(mac.identity, "-");
  assert.equal(mac.hardenedRuntime, false);
  assert.equal(mac.notarize, false);
});

test("leaving out what the computer plays is offered only where it works", () => {
  for (const [platform, version, works] of [
    ["darwin", "13.7.1", false],
    ["darwin", "14.1.2", false],
    ["darwin", "14.2", true],
    ["darwin", "15.0", true],
    ["darwin", "26.2.1", true],
    ["win32", "10.0.19045", false],
    ["win32", "10.0.22000", true],
    ["win32", "10.0.26200", true],
    ["linux", "6.8.0", false],
    ["darwin", "", false],
  ])
    assert.equal(hearsPlayback(platform, version), works, version);
});

// A Mac with its lists of permissions. Pebble's own tools run against it.
function permissionsOfAMac({ id = "app.pebble.sky", signature, fails } = {}) {
  const files = {
    "Info.plist": `<dict><key>CFBundleIdentifier</key>\n\t<string>${id}</string></dict>`,
  };
  const mac = { signature, files, calls: [], reset: [] };
  const disk = {
    readFileSync(file) {
      const text = files[path.basename(file)];
      if (text === undefined) throw Error("ENOENT");
      return text;
    },
    writeFileSync(file, text) {
      if (mac.full) throw Error("ENOSPC");
      files[path.basename(file)] = text;
    },
  };
  const run = (file, args, options, done) => {
    mac.calls.push([file, ...args]);
    if (fails?.test(file)) return done(Error("failed"));
    if (args[0] === "reset") {
      mac.reset.push(args[1]);
      return done(null, "Successfully reset", "");
    }
    done(null, mac.signature, "Executable=/Applications/Pebble Sky.app/…\n");
  };
  mac.start = (state) =>
    new OldAccess("/Applications/Pebble Sky.app", "/home/signatures.json", {
      run,
      disk,
    }).clear({ input: "allow", screen: "allow", mic: "allow", ...state });
  mac.old = () =>
    new OldAccess("/Applications/Pebble Sky.app", "", { run, disk });
  return mac;
}
const adHoc = (hash) => `# designated => cdhash H"${hash}"\n`;
const certified = `designated => identifier "app.pebble.sky" and certificate leaf = H"ab12"\n`;

test("old Mac permissions go at the first start of a new signature, once", async () => {
  const mac = permissionsOfAMac({ signature: adHoc("01") });
  assert.deepEqual(await mac.start({ mic: "settings" }), [
    "input",
    "screen",
    "mic",
    "sound",
  ]);
  assert.deepEqual(mac.calls, [
    ["/usr/bin/codesign", ...["-d", "-r-", "/Applications/Pebble Sky.app"]],
    ...["Accessibility", "ScreenCapture", "Microphone", "AudioCapture"].map(
      (list) => ["/usr/bin/tccutil", "reset", list, "app.pebble.sky"],
    ),
  ]);
  // The same app again. Whatever is off now, the entry can be a fresh one that
  // macOS tells this app about only after a restart.
  mac.reset.length = 0;
  assert.deepEqual(await mac.start({ mic: "settings" }), []);
  // Another build with an ad hoc signature is another app to macOS.
  mac.signature = adHoc("02");
  assert.deepEqual(await mac.start(), ["input", "screen", "sound"]);
  // The move to a certificate is the last time. Later versions carry the same.
  mac.signature = certified;
  mac.reset.length = 0;
  await mac.start();
  assert.equal(mac.reset.length, 3);
  for (let version = 0; version < 3; version++) await mac.start();
  assert.equal(mac.reset.length, 3);
  // Going back to a build from before doesn't take anything away either.
  mac.signature = adHoc("02");
  assert.deepEqual(await mac.start(), []);
});

test("a permission that counts is never removed", async () => {
  const ready = { input: "ready", screen: "ready", mic: "ready" };
  const mac = permissionsOfAMac({ signature: certified });
  assert.deepEqual(await mac.start(ready), []);
  const other = permissionsOfAMac({ signature: certified });
  await other.start({ ...ready, screen: "allow" });
  assert.deepEqual(other.reset, ["ScreenCapture", "AudioCapture"]);
  // What the owner of the Mac decided stays.
  const managed = permissionsOfAMac({ signature: certified });
  await managed.start({ ...ready, mic: "restricted" });
  assert.deepEqual(managed.reset, []);
});

test("without an ID, a signature or a note, nothing is reset", async () => {
  // tccutil without an ID would reset every app.
  for (const id of ["", "All", "a b.c"]) {
    const mac = permissionsOfAMac({ id, signature: certified });
    assert.deepEqual(await mac.start(), []);
    assert.deepEqual(await mac.old().reset(["sound"]), []);
    assert.deepEqual(mac.reset, []);
  }
  const gone = permissionsOfAMac({ signature: certified });
  delete gone.files["Info.plist"];
  assert.deepEqual(await gone.start(), []);
  for (const options of [
    { signature: "code object is not signed at all" },
    { signature: certified, fails: /codesign/ },
  ]) {
    const mac = permissionsOfAMac(options);
    assert.deepEqual(await mac.start(), []);
    assert.deepEqual(mac.reset, []);
  }
  const full = permissionsOfAMac({ signature: certified });
  full.full = true;
  assert.deepEqual(await full.start(), []);
  assert.deepEqual(full.reset, []);
  // A damaged list counts as none.
  const damaged = permissionsOfAMac({ signature: certified });
  damaged.files["signatures.json"] = "{";
  assert.equal((await damaged.start()).length, 3);
  const failed = permissionsOfAMac({ signature: certified, fails: /tccutil/ });
  assert.deepEqual(await failed.start(), []);
});

test("macOS asks again about the Mac's sound after a no", async () => {
  const mac = permissionsOfAMac({ signature: certified });
  assert.deepEqual(await mac.old().reset(["sound"]), ["sound"]);
  assert.deepEqual(mac.reset, ["AudioCapture"]);
});

test("builds from source never share an ID with the installed app", () => {
  const { build, scripts } = require("../package.json");
  const id = /--config\.appId=(\S+)/.exec(scripts.pack)?.[1];
  assert(id && id !== build.appId);
  assert(!scripts.dist.includes("appId"));
});
