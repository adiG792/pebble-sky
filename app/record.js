const fs = require("node:fs");
const { saveFile } = require("./save-file");

// What Pebble did, for the person to read. It stays on this computer. Unless
// they turn on “Keep it”, it's only in memory and gone when Pebble quits. There
// are no pictures in it, and of typed text only how long it was.
const mostRequests = 50,
  mostSteps = 200,
  mostText = 300;
const kinds = ["done", "reply", "paused", "missed", "notice", "note"];
const clip = (text) => {
  const line = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > mostText ? line.slice(0, mostText - 1) + "…" : line;
};

function noted({ action, text, dy }, at) {
  const step = { at, action };
  if (action === "type") step.length = [...String(text ?? "")].length;
  else if (["press", "open"].includes(action)) step.text = clip(text);
  else if (action === "scroll") step.down = dy > 0;
  return step;
}

class Record {
  #entries = [];
  #open = null;

  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.keep = false;
  }
  // Once the app knows where its data is and what the person chose.
  open(file, keep) {
    this.file = file;
    this.keep = keep;
    if (!keep) return this.#remove();
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      if (Array.isArray(saved))
        this.#entries = saved.filter(valid).slice(-mostRequests);
    } catch {
      // There is none yet, or it isn't readable. A new one takes its place.
    }
  }
  #save() {
    if (!this.keep || !this.file) return;
    try {
      saveFile(this.file, JSON.stringify(this.#entries));
    } catch {
      // A full disk must never stop a request.
    }
  }
  // A new request ends the one before it, whatever became of that.
  start(request) {
    this.end("stopped");
    this.#open = {
      // Its time is also how the bar names one of them.
      at: Math.max(this.now(), (this.#entries.at(-1)?.at ?? 0) + 1),
      request: clip(request),
      service: "",
      pictures: 0,
      steps: [],
    };
  }
  // A live conversation has no words to start with.
  #now() {
    if (!this.#open) this.start("");
    return this.#open;
  }
  // Which AI got a picture of the screen, or none if it runs right here.
  picture(service) {
    const entry = this.#open;
    if (!entry) return;
    entry.pictures++;
    entry.service = service ?? "";
  }
  steps(list) {
    if (!list.length) return;
    this.#now();
    const at = this.now() - this.#open.at;
    const free = mostSteps - this.#open.steps.length;
    this.#open.steps.push(...list.slice(0, free).map((s) => noted(s, at)));
  }
  // The person's answer to a question of Pebble's belongs to the next step.
  asked(kind, allowed) {
    if (this.#now().steps.length >= mostSteps) return;
    const at = this.now() - this.#open.at;
    this.#open.steps.push({
      at,
      action: "asked",
      kind: clip(kind),
      allowed: !!allowed,
    });
  }
  checked(kind) {
    if (this.#open) this.#open.checked = kind;
  }
  end(kind, said = "") {
    const entry = this.#open;
    if (!entry) return;
    this.#open = null;
    // Nothing was asked of it and nothing happened.
    if (!entry.request && !entry.steps.length) return;
    entry.end = kind === "stopped" || kinds.includes(kind) ? kind : "notice";
    entry.said = clip(said);
    entry.took = Math.max(0, this.now() - entry.at);
    this.#entries = [...this.#entries, entry].slice(-mostRequests);
    this.#save();
    return entry;
  }
  // The newest first.
  list() {
    return structuredClone(this.#entries).reverse();
  }
  setKeep(keep) {
    this.keep = keep;
    if (keep) this.#save();
    else this.#remove();
  }
  clear() {
    this.#entries = [];
    this.#remove();
  }
  #remove() {
    if (this.file) fs.rmSync(this.file, { force: true });
  }
}
// The file can be from another version, or somebody changed it.
function valid(entry) {
  return (
    !!entry &&
    Number.isFinite(entry.at) &&
    Number.isFinite(entry.took) &&
    Number.isInteger(entry.pictures) &&
    ["request", "service", "said", "end"].every(
      (name) => typeof entry[name] === "string",
    ) &&
    Array.isArray(entry.steps) &&
    entry.steps.every((s) => typeof s?.action === "string")
  );
}

module.exports = { Record };
