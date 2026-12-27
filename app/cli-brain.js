const Brain = require("./brain");
const cli = require("./cli");
const { ready, transcribe } = require("./local-services");

// Claude Code, Antigravity or Muse Code on this computer, with the sign-in it
// already has. Speech becomes text on this computer, like for any other AI.
const refusals = {
  404: "{service} isn’t installed on this computer any more.",
  409: "Paused · A newer request took over.",
  424: "{service} is signed out. Open a terminal, sign in there, then try again.",
  429: "Your {service} plan is at its limit. Try again later, or switch to another AI.",
  504: "{service} took too long to answer. Try again.",
};
const refusal = (status) =>
  refusals[status] ||
  "{service} couldn’t answer. Open it in a terminal to see if it works there, then try again.";

class CliBrain extends Brain {
  constructor(_, options, engine) {
    const id = options.provider;
    super("", options, (_address, init) =>
      cli.respond(engine ?? cli.engine(id), JSON.parse(init.body), init.signal),
    );
    this.service = cli.names[id];
    this.endpoint = id;
  }
  words(audio, signal) {
    return transcribe(audio, fetch, signal, this.language, this.tr);
  }
  async voiceReady() {
    const speech = ready("whisper", fetch);
    await this.warmed();
    await speech;
  }
  say(text) {
    const values = { service: this.service };
    return this.tr?.(text, values) ?? text.replace("{service}", this.service);
  }
  refused(status) {
    return this.say(refusal(status));
  }
  failure(error) {
    return this.refused(error?.name === "TimeoutError" ? 504 : 503);
  }
}

// Asks for one word, with nothing of the person or their screen, to see that
// it's signed in and answers. Returns what is wrong, or nothing.
async function checkCli(id, model, engine = cli.engine(id)) {
  const response = await cli.respond(engine, {
    model,
    messages: [
      { role: "system", content: "Answer in one word." },
      { role: "user", content: "Say ready." },
    ],
  });
  if (response.ok) return;
  return { text: refusal(response.status), values: { service: cli.names[id] } };
}
module.exports = { CliBrain, checkCli, refusals, refusal };
