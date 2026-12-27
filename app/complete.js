const { navigation, spoken } = require("./commands");
const { numberCommand } = require("./controls/numbers");

// Are these words a whole built-in command, so Pebble can act after a short
// pause? This only decides how long to wait. It never runs anything.
// “Click” can go on with “the second tab”, and typed words or a pressed key
// may be only the start. Those wait, and so does anything for the AI.
function complete(text, shortcuts, language) {
  if (["show", "hide"].includes(numberCommand(text, false, language)))
    return true;
  const step = shortcuts.peek(text, language);
  if (["scroll", "open", "copy_region"].includes(step?.action)) return true;
  return (
    step?.action === "press" &&
    (navigation(step) || !/^press\b/.test(spoken(text)))
  );
}
// Nobody ends a request on these words. Somebody who pauses after one is still
// looking for the next.
const unfinished =
  /(?:^|\s)(?:a|an|the|my|your|his|her|their|our|this|that|these|those|and|or|but|so|then|because|if|when|while|until|which|who|with|without|to|from|of|for|in|into|on|onto|at|by|about|as|like|than|between|is|are|was|were|be|can|could|would|should|will|please|also|just|maybe|say|saying|type|write|click|press|open|search|find|send|make|go|uh+|um+|erm*|hmm+|okay|ok|hey|well|actually|wait|pebble|bob)$/i;
// Does this sound like a whole sentence, so that a shorter pause is enough?
// Only for English. In another language, everyone gets the full pause.
function finished(text, language = "auto") {
  if (!["auto", "en"].includes(language) || !/^[\x20-\x7e’“”]+$/.test(text))
    return false;
  const words = text.trim();
  if (/(?:[,;:-]|\.\.\.)$/.test(words)) return false;
  const plain = words.replace(/[.!?"”]+$/, "");
  // Typing is dictation, and people think in the middle of that.
  if (/\b(?:type|write|reply|dictate|say)\b/i.test(plain)) return false;
  return plain.split(/\s+/).length >= 2 && !unfinished.test(plain);
}
module.exports = { complete, finished };
