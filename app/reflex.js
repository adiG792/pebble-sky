const { spoken } = require("./commands");
const { numberCommand } = require("./controls/numbers");

// What Pebble does by reflex, without asking its brain. A request often starts
// with something plain, such as “open Safari and look for …”. That part happens
// right away, even while the person is still talking, and the brain gets the
// rest with a picture of the result.

// Words that join two instructions. A comma alone can also be inside of one.
const joint =
  /(?:\s*[,;.]\s*|\s+)(?:(?:and\s+)?(?:then|after that|next)|and)\s+/gi;
// “Open Notes and Calendar” is one instruction. After the joint there has to be
// something to do.
const verb =
  /^(?:please\s+)?(?:open|go|click|tap|press|hit|select|choose|pick|type|write|scroll|search|look|find|google|play|pause|show|tell|read|close|quit|start|stop|turn|set|make|create|add|send|copy|paste|zoom|switch|mute|unmute|take|record|check|mark|highlight|point|circle|draw|label|move|drag|fill|enter|give|explain|summari[sz]e|reply|book|buy|order|save|download|delete|rename|new|skip|refresh|reload|watch|sign|log|message|call|email|mail|text|ask|remind|schedule|share|post|star|follow|like|subscribe|add|try|use|install|remove|clear|put|get|let|help)\b/i;
// Changing one's mind. Then nothing may start before the whole request is known.
const doubt =
  /\b(?:don['’]?t|do not|never ?mind|not|wait|cancel|instead|if|unless|when|after|before|without)\b/i;

// The first instruction and what follows it. Nothing if there is only one.
function split(text) {
  if (typeof text !== "string") return null;
  for (const at of text.matchAll(joint)) {
    const first = text.slice(0, at.index).trim();
    const rest = text.slice(at.index + at[0].length).trim();
    if (first && rest && verb.test(rest)) return { first, rest };
  }
  return null;
}
// Typing comes last. In “type hello and open the door”, all of it is the text.
const literal = (text) =>
  /^(?:type|write|say|label|run workflow|save workflow)\b/i.test(spoken(text));

// The leading instructions that Pebble can do by itself, in order. `match` finds
// a built-in command for some words, or nothing.
function lead(text, match, most = 4) {
  const steps = [];
  let rest = text;
  while (steps.length < most && !literal(rest)) {
    const parts = split(rest);
    if (!parts || doubt.test(parts.first)) break;
    const step = match(parts.first);
    if (!step) break;
    // “Google how to open and close a valve” is one search.
    if (
      step.url &&
      !/^(?:then )?(?:click|open|scroll|tell|read|play|show|summari|go|pick|select|choose|explain)/i.test(
        parts.rest,
      ) &&
      !/\bthen\b/i.test(rest)
    )
      break;
    steps.push({ words: parts.first, step });
    rest = parts.rest;
  }
  return { steps, rest };
}
// What may start before the person has finished. It can't change or lose
// anything.
const harmless = (step) => step?.action === "open";

const plain = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// The rest of a request whose beginning has already happened. The recognizer can
// still change its mind about earlier words. Then nothing can be left out.
function without(done, text) {
  const start = plain(done);
  const parts = split(text);
  return parts && plain(parts.first) === start ? parts.rest : null;
}
// “Click Send” and “press the Save button”: the name on something in the window.
// Anything that needs eyes, such as “the second one” or “the blue one”, doesn't.
const eyes =
  /\b(?:first|second|third|fourth|fifth|last|next to|above|below|under|left|right|top|bottom|middle|corner|red|blue|green|yellow|big|small|one|ones|it|that|this|there|here|every|all|both|any|some|and|then|of|for|with|from|in|on|video|image|picture|photo|icon|result|link to)\b/i;
function named(text) {
  const found =
    /^(?:click|tap|hit|select|choose|press)(?: on)? (?:the )?(.{1,60}?)(?: (?:button|link|tab|checkbox|menu|option))?$/.exec(
      spoken(text),
    );
  const name = found?.[1].replace(/^["“”']|["“”']$/g, "").trim();
  if (!name || eyes.test(name) || /^\d+$/.test(name)) return;
  if (numberCommand(text) !== undefined) return;
  return name;
}
// Takes away what Pebble has drawn.
const clears = (text) =>
  /^(?:clear|remove|erase|hide|delete) (?:(?:all|the|my|your|these|those|of) )*(?:drawings?|marks?|markings|annotations?|labels?|boxes|circles|highlights?|lines)(?: (?:on|from) (?:the |my )?screen)?$/.test(
    spoken(text),
  );

module.exports = {
  split,
  lead,
  harmless,
  without,
  named,
  clears,
};
