// Websites and searches that open without asking the AI. Only a clear address,
// a well-known name or a named search counts. “Search for X” alone can be about
// the app in front, so that stays with the AI.
const sites = {
  youtube: "www.youtube.com",
  google: "www.google.com",
  gmail: "mail.google.com",
  "google mail": "mail.google.com",
  "google docs": "docs.google.com",
  "google drive": "drive.google.com",
  "google sheets": "sheets.google.com",
  "google calendar": "calendar.google.com",
  "google maps": "www.google.com/maps",
  "google photos": "photos.google.com",
  github: "github.com",
  reddit: "www.reddit.com",
  wikipedia: "www.wikipedia.org",
  amazon: "www.amazon.com",
  netflix: "www.netflix.com",
  linkedin: "www.linkedin.com",
  instagram: "www.instagram.com",
  facebook: "www.facebook.com",
  twitter: "x.com",
  "whatsapp web": "web.whatsapp.com",
  chatgpt: "chatgpt.com",
  claude: "claude.ai",
  gemini: "gemini.google.com",
  notion: "www.notion.so",
  figma: "www.figma.com",
  "stack overflow": "stackoverflow.com",
  "hacker news": "news.ycombinator.com",
};
const searches = {
  google: "https://www.google.com/search?q=",
  "the web": "https://www.google.com/search?q=",
  "the internet": "https://www.google.com/search?q=",
  youtube: "https://www.youtube.com/results?search_query=",
  wikipedia: "https://en.wikipedia.org/w/index.php?search=",
  github: "https://github.com/search?q=",
  reddit: "https://www.reddit.com/search/?q=",
  amazon: "https://www.amazon.com/s?k=",
  "google maps": "https://www.google.com/maps/search/",
};
const browsers = {
  safari: "Safari",
  chrome: "Google Chrome",
  "google chrome": "Google Chrome",
  arc: "Arc",
  brave: "Brave Browser",
  firefox: "Firefox",
  edge: "Microsoft Edge",
};
const inBrowser =
  "(?:\\s+(?:on|in|with|using)\\s+(?:the\\s+)?(safari|google chrome|chrome|arc|brave|firefox|edge)(?:\\s+(?:app|browser))?)?";
// A file name such as “notes.txt” isn't an address without more to go on.
const endings =
  "com|org|net|io|ai|app|dev|co|in|uk|de|fr|es|it|nl|eu|us|ca|au|jp|me|tv|gg|xyz|info|edu|gov|so|page|site|store|tech|cloud|news|blog";
const address = `(?:https?://)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${endings})(?:[/?#]\\S*)?`;
const visit = new RegExp(
  `^(?:go to|open|visit|browse to|load|search|take me to)\\s+(${address})${inBrowser}$`,
  "i",
);
const known = new RegExp(
  `^(go to|open|visit|browse to|load|take me to)\\s+([a-z ]+?)(?:\\s+(?:website|site|homepage))?${inBrowser}$`,
  "i",
);
const places = Object.keys(searches).join("|");
const placeFirst = new RegExp(
  `^(?:search|look on|look up on)(?:\\s+(?:on|in))?\\s+(${places})\\s+for\\s+(.+?)${inBrowser}$`,
  "i",
);
const placeLast = new RegExp(
  `^(?:search(?:\\s+for)?|look up)\\s+(.+?)\\s+on\\s+(${places})${inBrowser}$`,
  "i",
);
const google = new RegExp(`^google\\s+(?:for\\s+)?(.+?)${inBrowser}$`, "i");

function step(url, browser) {
  const parsed = webAddress(url);
  if (!parsed) return;
  return {
    action: "open",
    text: parsed.hostname.replace(/^www\./, ""),
    url: parsed.href,
    ...(browser && { browser: browsers[browser.toLowerCase()] }),
  };
}
// Only ordinary web pages, without a name or password in the address.
function webAddress(value) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  return url &&
    ["http:", "https:"].includes(url.protocol) &&
    !url.username &&
    !url.password
    ? url
    : null;
}
// `text` keeps its capitals, because the end of an address can need them.
function website(text) {
  const line = text.trim().replace(/[.!?]+$/, "");
  let found = visit.exec(line);
  if (found)
    return step(
      /^https?:/i.test(found[1]) ? found[1] : "https://" + found[1],
      found[2],
    );
  found = known.exec(line);
  const name = found?.[2].toLowerCase().trim();
  if (found && Object.hasOwn(sites, name))
    return step("https://" + sites[name], found[3]);
  let query, place, browser;
  if ((found = placeFirst.exec(line))) [, place, query, browser] = found;
  else if ((found = placeLast.exec(line))) [, query, place, browser] = found;
  else if ((found = google.exec(line))) [, query, browser] = found;
  // The names of Google's own services aren't something to search for.
  if (
    !query ||
    (!place && Object.hasOwn(sites, "google " + query.toLowerCase()))
  )
    return;
  return step(
    searches[(place || "google").toLowerCase()] + encodeURIComponent(query),
    browser,
  );
}
module.exports = { website, webAddress, browsers };
