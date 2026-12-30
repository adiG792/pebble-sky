const { languageCode } = require("./languages");
const { pointerMode } = require("./input-guard");
const { modes } = require("./finish-check");

// Settings apply one at a time, as soon as someone changes them. Each has its
// own check, so a window can't store anything else.
const reviewModes = ["show", "all", "matters", "never"];
const flag = (value) => typeof value === "boolean";
const options = {
  voice: flag,
  autoListen: flag,
  localVoice: flag,
  ignoreSound: flag,
  micKey: flag,
  slow: flag,
  pace: (value) => ["deliberate", "balanced", "fast"].includes(value),
  shareControls: flag,
  oneWindow: flag,
  keepRecord: flag,
  checkResult: (value) => modes.includes(value),
  // How often an AI may look and act for one request before it checks in.
  longest: (value) => [10, 20, 40].includes(value),
  reviewMode: (value) => reviewModes.includes(value),
  speed: (value) => ["", "priority", "ultrafast"].includes(value),
  pointerMode: (value) => value === pointerMode(value),
  language: (value) =>
    typeof value === "string" && languageCode(value) === value,
  preferences: (value) => typeof value === "string" && value.length <= 3000,
  show: (value) => ["bar", "dock", "both"].includes(value),
  setupStep: (value) =>
    typeof value === "string" && /^[a-z]{1,20}$/.test(value),
};
function setOption(config, name, value) {
  if (!Object.hasOwn(options, name) || !options[name](value))
    throw Error("That setting couldn’t be changed.");
  const next = { ...config, [name]: value };
  if (name === "pace") next.slow = value === "deliberate";
  // This is their own choice now, so an update leaves it alone.
  if (name === "reviewMode") next.asksLess = true;
  return next;
}
module.exports = { setOption };
