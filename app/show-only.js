// “Only show me”: the AI explains and points, and the person does the clicking.
// This is decided here and not by the AI, whatever it was told or read.
const marks = new Set(["label", "box", "line", "wait"]);
const onlyShows = (steps) => steps.every(({ action }) => marks.has(action));

const instruction =
  "The user only wants to be shown what to do. Never click, type, press, scroll or open anything. Point to the next place with box, line or label, say in a few words what to do there, and end your answer. Don't say that you did it.";
const refusal =
  "Nothing ran. The user chose to be shown what to do, so only box, line, label and wait work. Point to the place and explain in a few words what to do there. Don't say that it's done.";

// Wraps what runs an AI's steps. Commands that people say themselves, like
// “Scroll down”, don't come through here.
const showing =
  (active, act) =>
  (steps, ...more) =>
    active() && !onlyShows(steps)
      ? Promise.resolve(refusal)
      : act(steps, ...more);

module.exports = { onlyShows, showing, instruction, refusal };
