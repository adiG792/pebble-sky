// What a step of the record says. Settings shows it, and Copy uses the same
// words. See record.js for what is in it.
const stepNames = {
  click: "Clicked",
  double_click: "Double-clicked",
  right_click: "Right-clicked",
  click_control: "Clicked",
  move: "Moved the pointer",
  copy_region: "Took a screenshot",
  record: "Recorded the screen",
  wait: "Waited",
  label: "Pointed something out",
  box: "Pointed something out",
  line: "Pointed something out",
  system: "Changed a setting",
};
const askedNames = {
  pay: "Asked you before paying",
  delete: "Asked you before deleting",
  run: "Asked you before running a command",
  send: "Asked you before sending",
  record: "Asked you before recording",
  move: "Asked you before moving something",
  agree: "Asked you before agreeing to something",
};
const endNames = {
  done: "Done",
  reply: "Answered",
  paused: "Paused",
  missed: "Didn’t catch it",
  notice: "Needed your attention",
  note: "Ended with a note",
  stopped: "Stopped",
};
const checkNames = {
  done: "Checked. Everything is there.",
  missing: "Checked. Something may be missing.",
  unsure: "Checked. The screen didn’t show it.",
  stopped: "Checked. It needs you.",
};
const named = (table, key) => (Object.hasOwn(table, key) ? table[key] : null);

function stepWords(step, tr) {
  const { action, text = "", length = 0 } = step;
  if (action === "asked")
    return (
      tr(named(askedNames, step.kind) ?? "Asked you before a step") +
      " · " +
      tr(step.allowed ? "You allowed it" : "You didn’t allow it")
    );
  if (action === "type")
    return tr("Typed {count} characters", { count: length });
  if (action === "press") return tr("Pressed {keys}", { keys: text });
  if (action === "open") return tr("Opened {name}", { name: text });
  if (action === "scroll")
    return tr(step.down ? "Scrolled down" : "Scrolled up");
  return tr(named(stepNames, action) ?? "Worked on the screen");
}
const endWords = ({ end }, tr) => tr(named(endNames, end) ?? "Stopped");
const checkWords = ({ checked }, tr) =>
  named(checkNames, checked) ? tr(checkNames[checked]) : "";
const requestWords = ({ request }, tr) => request || tr("A spoken request");
function picturesWords({ pictures = 0, service = "" }, tr) {
  if (!pictures) return tr("No picture of your screen was sent.");
  if (!service) return tr("Pictures of your screen stayed on this computer.");
  return tr(
    pictures === 1
      ? "1 picture of your screen went to {service}."
      : "{count} pictures of your screen went to {service}.",
    { count: pictures, service: tr(service) },
  );
}
const clock = (at, locale) =>
  new Date(at).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

// One request as plain text, such as for a bug report.
function entryText(entry, tr, locale) {
  return [
    requestWords(entry, tr),
    clock(entry.at, locale) + " · " + endWords(entry, tr),
    ...entry.steps.map((s) => "- " + stepWords(s, tr)),
    checkWords(entry, tr),
    entry.said,
    picturesWords(entry, tr),
  ]
    .filter(Boolean)
    .join("\n");
}

if (typeof module !== "undefined")
  module.exports = {
    stepNames,
    askedNames,
    endNames,
    checkNames,
    stepWords,
    endWords,
    checkWords,
    requestWords,
    picturesWords,
    clock,
    entryText,
  };
