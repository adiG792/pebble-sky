// The display that the marks are for. It's the whole window, unless the main
// process says that the system put the window somewhere else.
let area;
const areaWidth = () => area?.width ?? innerWidth;
const areaHeight = () => area?.height ?? innerHeight;
const inside = (value, max) => Math.max(8, Math.min(value, max - 8));
function bubble(text) {
  const label = document.createElement("span");
  label.dir = "auto";
  label.textContent = text;
  return label;
}
// The arrow points at the exact coordinate. Its label stays off it.
function pointer() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  // Center the outer edge of the stroked tip on the Windows target.
  svg.setAttribute(
    "viewBox",
    navigator.platform.startsWith("Win")
      ? "14.43 22.727 108 84"
      : "14.500 22 108 84",
  );
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<path d="M33 95 65 29q4-5 7 1l32 65q2 6-4 4L68 84 37 99q-6 2-4-4z"/>';
  return svg;
}
function placeLabel(
  el,
  step,
  x = (step.x * areaWidth()) / 1000,
  y = (step.y * areaHeight()) / 1000,
) {
  const label = bubble(step.text);
  el.replaceChildren(label, pointer());
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  const offset = 38;
  const below = y < h + offset + 8 && y < areaHeight() / 2;
  el.classList.toggle("below", below);
  label.style.left = inside(x - w / 2, areaWidth() - w) - x + "px";
  label.style.top =
    inside(below ? y + offset : y - offset - h, areaHeight() - h) - y + "px";
}
// Under a box or a line, or above it near the bottom of the screen.
function placeCaption(el, text) {
  const label = bubble(text);
  el.append(label);
  // Layout sizes, not what's on screen. The mark is still growing into place.
  const { offsetLeft: x, offsetTop: y, offsetWidth, offsetHeight } = el;
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  const gap = 12;
  const under = y + offsetHeight + gap;
  const top = under + h <= areaHeight() - 8 ? under : y - gap - h;
  const left = x + (offsetWidth - w) / 2;
  label.style.left = inside(left, areaWidth() - w) - x - el.clientLeft + "px";
  label.style.top = inside(top, areaHeight() - h) - y - el.clientTop + "px";
}
