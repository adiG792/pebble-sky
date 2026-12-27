const Brain = require("./brain");
const { cleanTranscript } = require("./commands");
const { ready, transcribe, packagedSpeech } = require("./local-services");

// The brain of this app is Pebble itself, on the Raspberry Pi at home. It uses
// the plans that are signed in there, so there is no key here to enter or lose.
// Speech becomes text on this computer when it can, and otherwise on the Pi.
const away =
  "Can’t reach Pebble at home. Check that the Pi is on and that this computer is on the same network.";

// macOS stops an app from reaching the home network until it is allowed to.
const blocked =
  "macOS keeps Pebble Sky from your Pi. Turn it on in System Settings › Privacy & Security › Local Network, then open Pebble again.";
const unreachable = (error, platform = process.platform) =>
  platform === "darwin" &&
  ["EHOSTUNREACH", "EPERM", "EACCES"].includes(error?.cause?.code)
    ? blocked
    : away;

const messages = {
  401: "Pebble doesn’t know this computer any more. Pair it again.",
  404: "Pebble on your Pi is older than this app. Update it, then try again.",
  409: "Paused · A newer request took over.",
  424: "Pebble is signed out of its AI on the Pi. Sign in there, then try again.",
  429: "Your AI plans on the Pi are at their limit. Try again later.",
  504: "Pebble took too long to answer. Try again.",
};
const refusal = (status) =>
  messages[status === 403 ? 401 : status] ||
  "Pebble couldn’t think of an answer. Try again.";
const identity = ({ deviceId, token }) => ({
  "Device-Id": deviceId,
  Authorization: "Bearer " + token,
});
async function listen(
  { language, tr = (text) => text },
  home,
  request,
  audio,
  signal,
) {
  const response = await request(home + "/pebble/hear", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/octet-stream" },
    // The Pi reads bare samples. A wave file starts with 44 bytes about them.
    body: Buffer.from(audio.slice(audio.indexOf(",") + 1), "base64").subarray(
      44,
    ),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  }).catch((error) => {
    throw signal.aborted
      ? error
      : Error(
          tr(
            error?.name === "TimeoutError" ? refusal(504) : unreachable(error),
          ),
        );
  });
  if (!response.ok) throw Error(tr(refusal(response.status)));
  const { text } = await response.json();
  return cleanTranscript(String(text ?? ""), language);
}
// For the microphone test in setup, before there is a request.
const hearAtHome = (pairing, audio, signal, language, request = fetch) =>
  listen(
    { language },
    pairing.url,
    (address, init) =>
      request(address, {
        ...init,
        headers: { ...init.headers, ...identity(pairing) },
      }),
    audio,
    signal,
  );

class PebbleBrain extends Brain {
  static label = "Pebble";

  constructor(_, options, request = fetch) {
    const { url } = options.pairing;
    const headers = identity(options.pairing);
    super("", options, (address, init) =>
      request(address, { ...init, headers: { ...init.headers, ...headers } }),
    );
    this.home = url;
    this.endpoint = url + "/pebble/desktop";
  }
  async words(audio, signal) {
    if (packagedSpeech())
      return transcribe(audio, fetch, signal, this.language, this.tr);
    return listen(this, this.home, this.request, audio, signal);
  }
  async voiceReady() {
    const speech = packagedSpeech() && ready("whisper", fetch);
    await this.warmed();
    await speech;
  }
  refused(status) {
    const text = refusal(status);
    return this.tr?.(text) ?? text;
  }
  failure(error) {
    if (error?.name === "TimeoutError") return this.refused(504);
    const text = unreachable(error);
    return this.tr?.(text) ?? text;
  }
}
module.exports = { PebbleBrain, hearAtHome, away, unreachable };
