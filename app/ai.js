// The services Pebble works with, in the words people see. Shared by the main
// process and its windows, so a key is recognized before anything is sent.
// “connection” is the id used in preferences. Live models hear you directly.
const terra = "Sees your screen well, and answers quickly.";
const services = [
  {
    name: "OpenAI",
    key: /^sk-(?:proj|svcacct|admin)-/,
    keyPage: "api",
    models: [
      {
        connection: "openai",
        id: "gpt-6.1-terra",
        name: "GPT-6.1 Terra",
        detail: "Sees your screen well. Billed separately from ChatGPT.",
      },
      {
        connection: "openai",
        id: "gpt-6.2-sol",
        name: "GPT-6.2 Sol",
        detail: "Better at long tasks. Costs more.",
      },
      {
        connection: "api",
        id: "gpt-realtime-2.1",
        name: "GPT Realtime 2.1",
        detail: "Hears you directly, so your voice goes to OpenAI.",
        live: true,
      },
    ],
  },
  {
    name: "Google",
    key: /^(?:AIza|AQ\.)/,
    keyPage: "gemini",
    models: [
      {
        connection: "gemini",
        id: "gemini-4-live",
        name: "Gemini 4 Live",
        detail: "Follows along live. Your voice and screen go to Google.",
        live: true,
      },
      {
        connection: "gemini",
        id: "gemini-3.8-live",
        name: "Gemini 3.8 Live",
        detail: "The earlier version. Also hears you directly.",
        live: true,
      },
      {
        connection: "google",
        id: "gemini-4-neon",
        name: "Gemini 4 Neon",
        detail: "Your voice stays on this computer.",
      },
    ],
  },
  {
    name: "OpenRouter",
    key: /^sk-or-/,
    keyPage: "openrouter",
    models: [
      {
        connection: "openrouter",
        id: "openai/gpt-6.1-terra",
        name: "GPT-6.1 Terra",
        detail: terra,
      },
      {
        connection: "openrouter",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        detail: "Anthropic’s small, quick model.",
      },
      {
        connection: "openrouter",
        id: "google/gemini-4-neon",
        name: "Gemini 4 Neon",
        detail: "Google’s quick model.",
      },
      {
        connection: "routerlive",
        id: "google/gemini-3.8-live",
        name: "Gemini 3.8 Live",
        detail: "Your voice and screen go to OpenRouter and Google.",
        live: true,
      },
    ],
  },
  {
    name: "Vercel",
    key: /^vck[_-]/,
    keyPage: "vercel",
    models: [
      {
        connection: "vercel",
        id: "openai/gpt-6.1-terra",
        name: "GPT-6.1 Terra",
        detail: terra,
      },
      {
        connection: "vercel",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        detail: "Anthropic’s small, quick model.",
      },
      {
        connection: "vercel",
        id: "google/gemini-4-neon",
        name: "Gemini 4 Neon",
        detail: "Google’s quick model.",
      },
    ],
  },
  {
    name: "DeepSeek",
    keyPage: "deepseek",
    models: [
      {
        connection: "deepseek",
        id: "deepseek-flash",
        name: "DeepSeek Flash",
        detail: terra,
      },
    ],
  },
  {
    name: "TrustedRouter",
    key: /^sk-tr-v1-/,
    keyPage: "trustedrouter",
    models: [
      {
        connection: "trustedrouter",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        detail: terra,
      },
    ],
  },
];
// Services whose whole catalogue can be browsed one level down.
const browsable = ["openrouter", "vercel", "deepseek", "trustedrouter"];
const chatModels = [
  {
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    detail: "Quick, and sees your screen well.",
  },
  {
    id: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    detail: "Better at long tasks. Uses more of your plan.",
  },
  {
    id: "gpt-6.3-astra",
    name: "GPT-6.3 Astra",
    detail: "The most capable. Uses the most of your plan.",
  },
];

// Happens on this computer. A key that two services share needs an answer.
function recognize(value) {
  const key = value.trim();
  const found = services.find((s) => s.key?.test(key));
  if (found) return { service: found.name };
  if (key.startsWith("sk-") && key.length > 8)
    return { ask: ["OpenAI", "DeepSeek"] };
  return { unknown: key.length > 8 };
}
const serviceFor = (connection) =>
  services.find((s) => s.models.some((m) => m.connection === connection));
const pebbleModels = [
  {
    connection: "pebble",
    id: "quick",
    name: "Quick",
    detail: "Answers in about a second, and clicks precisely.",
  },
  {
    connection: "pebble",
    id: "careful",
    name: "Careful",
    detail: "Better at long tasks. Uses more of your plan.",
  },
];
// The AI tools of a terminal, with the sign-in they already have.
const cliTools = [
  {
    id: "claude",
    name: "Claude",
    plan: "Uses the Claude plan you’re signed in to",
    guide: "claudeCode",
    install: {
      windows: "irm https://claude.ai/install.ps1 | iex",
      unix: "curl -fsSL https://claude.ai/install.sh | bash",
    },
    login: "claude",
    models: [
      ["quick", "Sonnet", "Answers in about a second, and clicks precisely."],
      ["careful", "Opus", "Better at long tasks. Uses more of your plan."],
    ],
  },
  {
    id: "agy",
    name: "Antigravity",
    plan: "Uses the Google plan you’re signed in to",
    guide: "antigravity",
    install: {
      windows: "irm https://antigravity.google/cli/install.ps1 | iex",
      unix: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    },
    login: "agy login",
    models: [
      ["quick", "Quick", "Clicks precisely, but takes several seconds."],
      ["careful", "Careful", "Thinks longer. Uses more of your plan."],
    ],
  },
  {
    id: "muse",
    name: "Muse",
    plan: "Uses the Meta account you’re signed in to",
    guide: "museCode",
    install: {
      windows: "irm https://dev.meta.ai/install.ps1 | iex",
      unix: "curl -fsSL https://dev.meta.ai/install.sh | bash",
    },
    login: "muse login",
    models: [
      ["quick", "Quick", "Uses the model chosen in Muse."],
      ["careful", "Careful", "Thinks longer. Uses more of your plan."],
    ],
  },
];
const cliModels = (connection) =>
  (cliTools.find((t) => t.id === connection)?.models ?? []).map(
    ([id, name, detail]) => ({ connection, id, name, detail }),
  );
const own = {
  ...Object.fromEntries(cliTools.map((t) => [t.id, t.name])),
  pebble: "Pebble",
  chatgpt: "ChatGPT",
  custom: "Your server",
  ollama: "Ollama",
  studio: "MonstarX Studio",
  minicpm: "MiniCPM",
  here: "On-device AI",
};
const serviceName = (connection) =>
  own[connection] || serviceFor(connection)?.name || "ChatGPT";
const known = [
  ...pebbleModels,
  ...services.flatMap((s) => s.models),
  ...chatModels,
  { id: "qwen3-vl-2b", name: "Qwen3-VL 2B" },
];
const modelName = (id, connection) =>
  cliModels(connection).find((m) => m.id === id)?.name ||
  known.find((m) => m.id === id)?.name ||
  id ||
  "";
const isLive = (connection) =>
  ["api", "gemini", "routerlive", "minicpm"].includes(connection);
// A live model next to one that keeps speech here, for the same key.
function livePair(connection) {
  const models = serviceFor(connection)?.models || [];
  const live = models.find((m) => m.live);
  const quiet = models.find((m) => !m.live);
  return live && quiet ? { live, quiet } : null;
}
if (typeof module !== "undefined")
  module.exports = {
    services,
    browsable,
    chatModels,
    pebbleModels,
    cliTools,
    cliModels,
    recognize,
    serviceFor,
    serviceName,
    modelName,
    isLive,
    livePair,
  };
