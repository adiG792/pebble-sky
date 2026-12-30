const { randomUUID } = require("node:crypto");
const ChatCompletions = require("./chat-completions");
const { quickInstructions } = require("./realtime");
const { complete, finished } = require("./complete");
const { desktopTool } = require("./zoom");

// What the AIs without a key have in common: a tool that has started already
// waits for the request, and all looks of one request go to the same one.
// Speech becomes text before the AI is asked. Whoever extends this says how,
// in words(audio, signal).
class Brain extends ChatCompletions {
  static stream = true;
  static rate = 16000;
  // The tool, or the Pi, has already tried again by itself.
  static retries = false;

  constructor(...args) {
    super(...args);
    this.speech.useLocalTranscription(
      (audio, signal) => this.words(audio, signal),
      this.partial &&
        ((text) => {
          this.partial(text);
          this.early?.(text);
        }),
      (text) => complete(text, this.shortcuts, this.language),
      (text) => finished(text, this.language),
    );
  }
  // Has the brain started and reading its instructions before anybody asks.
  // Nothing of the screen and no words are sent for that.
  warm() {
    const messages = [{ role: "system", content: this.instructions() }];
    return this.request(this.endpoint, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ ...this.payload(messages), warm: true }),
    });
  }
  async warmed() {
    const response = await this.warm().catch((error) => {
      throw Error(this.failure(error));
    });
    if (!response.ok) throw Error(this.refused(response.status));
  }
  instructions() {
    return quickInstructions + "\n" + (this.preferences ?? "");
  }
  // A tool that waits already has started with the usual instructions. The last
  // look at a result keeps them, so it doesn't have to start another one.
  keepsTools = true;
  fresh() {
    this.session = randomUUID();
  }
  ask(...args) {
    this.fresh();
    return super.ask(...args);
  }
  payload(messages, dialogue) {
    const { name, description, parameters } = desktopTool(this);
    return {
      session: this.session,
      model: this.model,
      stream: true,
      messages,
      ...(!dialogue && {
        tools: [
          { type: "function", function: { name, description, parameters } },
        ],
      }),
    };
  }
}
module.exports = Brain;
