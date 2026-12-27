const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);

// Things a Mac can do without looking at the screen: sound, music, appearance,
// battery and quitting an app. Each phrase maps to one fixed script. Words from
// the person never become part of one, apart from an installed app's own name.
const commands = {
  battery:
    /^(?:(?:what's|what is|what’s|check|show|tell me) (?:the |my )?)?battery(?: (?:level|status|percent|percentage|life|left))?$|^how(?:'s|’s| is) (?:the |my )?battery$|^how much battery(?: is left| do i have)?$/,
  dark: /^(?:turn on |switch to |use |enable )?dark mode(?: on)?$/,
  light:
    /^(?:turn on |switch to |use |enable )?light mode(?: on)?$|^turn off dark mode$/,
  mute: /^(?:mute|silence)(?: (?:the |my )?(?:mac|volume|sound|audio))?$/,
  unmute: /^unmute(?: (?:the |my )?(?:mac|volume|sound|audio))?$/,
  louder: /^(?:volume up|turn (?:the )?volume up|turn it up|louder)$/,
  quieter: /^(?:volume down|turn (?:the )?volume down|turn it down|quieter)$/,
  pause: /^(?:pause|stop) (?:the |my )?(?:music|song|spotify)$/,
  play: /^(?:play|resume) (?:the |my )?(?:music|song|spotify)$/,
  skip: /^(?:next|skip)(?: the| this)? (?:song|track)$/,
};
function systemCommand(text, installed = {}, nameOf = (name) => name) {
  for (const [name, pattern] of Object.entries(commands))
    if (pattern.test(text)) return { action: "system", text: name };
  const volume =
    /^(?:set (?:the )?)?volume (?:to )?(\d{1,3})(?:%| percent)?$/.exec(text);
  if (volume && +volume[1] <= 100)
    return { action: "system", text: "volume", level: +volume[1] };
  const said = /^quit (?:the )?(.+?)(?: app)?$/.exec(text)?.[1];
  const quit = said && nameOf(said);
  if (quit && Object.hasOwn(installed, quit))
    return { action: "system", text: "quit", app: installed[quit][0] };
}
const known = [...Object.keys(commands), "volume", "quit"];
const player = (verb) => `if application "Spotify" is running then
tell application "Spotify" to ${verb}
else if application "Music" is running then
tell application "Music" to ${verb}
else
error "No music app is open."
end if`;
const louder = (
  by,
) => `set v to (output volume of (get volume settings)) + (${by})
if v > 100 then set v to 100
if v < 0 then set v to 0
set volume output volume v
return v`;
const dark = (on) =>
  `tell application "System Events" to tell appearance preferences to set dark mode to ${on}`;
// Returns what to say, in English, with its values.
async function runSystem({ text, level, app }, signal, exec = run) {
  const script = async (source, ...args) => {
    const { stdout } = await exec(
      "/usr/bin/osascript",
      ["-e", source, ...args],
      { signal, timeout: 6000 },
    );
    return String(stdout).trim();
  };
  if (text === "battery") {
    const { stdout } = await exec("/usr/bin/pmset", ["-g", "batt"], {
      signal,
      timeout: 6000,
    });
    const percent = /(\d{1,3})%/.exec(stdout)?.[1];
    if (!percent) return ["This computer has no battery."];
    return [
      /AC Power/.test(stdout)
        ? "Battery at {percent}%, plugged in."
        : "Battery at {percent}%.",
      { percent },
    ];
  }
  if (text === "dark" || text === "light") await script(dark(text === "dark"));
  else if (text === "mute") await script("set volume with output muted");
  else if (text === "unmute") await script("set volume without output muted");
  else if (text === "volume") {
    if (!Number.isInteger(level) || level < 0 || level > 100)
      throw Error("Unsupported action");
    await script("set volume output volume " + level);
    return ["Volume {level}%", { level }];
  } else if (text === "louder" || text === "quieter")
    return [
      "Volume {level}%",
      { level: await script(louder(text === "louder" ? 10 : -10)) },
    ];
  else if (text === "quit")
    await script(
      "on run argv\ntell application (item 1 of argv) to quit\nend run",
      app,
    );
  else await script(player(text === "skip" ? "next track" : text));
  return ["Done"];
}
// The apps on this Mac, by the name people say. Names that aren't plain words
// can't be said, and those that Pebble knows already keep their meaning.
function installedApps(list, taken) {
  const found = {};
  for (const file of list) {
    const name = /^([^/]{1,60})\.app$/.exec(file)?.[1];
    const said = name?.toLowerCase();
    if (!said || !/^[\p{L}\p{N}][\p{L}\p{N} .+&'’-]*$/u.test(said)) continue;
    if (!taken(said)) found[said] = [name];
  }
  return found;
}
module.exports = {
  systemCommand,
  runSystem,
  installedApps,
  systemNames: known,
};
