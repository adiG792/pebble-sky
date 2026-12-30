// Corner shapes follow the system, as in Pebble's other windows.
if (!/Mac/.test(navigator.platform))
  document.documentElement.classList.add("win");
if (navigator.platform.startsWith("Win"))
  document.documentElement.classList.add("windows");
// The full-screen window can be a fraction of a DIP wider than the monitor.
// Position its marks from the native pixel offset when supplied.
function overlayPoint({ x, y }, pixel) {
  if (pixel)
    return { x: pixel.x / devicePixelRatio, y: pixel.y / devicePixelRatio };
  return { x: (x * areaWidth()) / 1000, y: (y * areaHeight()) / 1000 };
}
const place = (el, left, top, width, height) =>
  Object.assign(el.style, {
    left: left + "px",
    top: top + "px",
    width: width + "px",
    height: height + "px",
  });
function add(action) {
  const el = document.createElement("div");
  el.className = "mark " + action;
  document.body.append(el);
  return el;
}
// A box stands a little outside its target, but never off the screen.
function drawBox(el, x, y, w, h) {
  const edge = 4;
  const left = Math.max(edge, x - 10);
  const top = Math.max(edge, y - 10);
  const right = Math.min(areaWidth() - edge, x + w + 10);
  const bottom = Math.min(areaHeight() - edge, y + h + 10);
  place(el, left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
function drawLine(el, x, y, w, h) {
  place(el, x, y, w, h);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.innerHTML = '<line x2="100%" y2="100%"/>';
  el.append(svg);
}
// Pebble's own pointer. The tip is the exact place. It
// glides there from where it last was, and dips as it presses.
let pointerEl;
function movePointer(step, pixel) {
  const { x, y } = overlayPoint(step, pixel);
  const at = `translate(${x}px, ${y}px)`;
  if (!pointerEl?.isConnected) {
    pointerEl = document.createElement("div");
    pointerEl.innerHTML =
      '<svg viewBox="12 20 102 80"><path d="M33 95 65 29q4-5 7 1l32 65q2 6-4 4L68 84 37 99q-6 2-4-4z"/></svg>';
    pointerEl.className = "pointer";
    document.body.append(pointerEl);
    // The first time, it comes up from a little below.
    pointerEl.style.transform = at + " translate(40px, 60px)";
    void pointerEl.offsetWidth;
  }
  pointerEl.className = ["pointer", step.slow && "slow", step.fast && "fast"]
    .filter(Boolean)
    .join(" ");
  pointerEl.style.transform = at;
}
function tapPointer() {
  if (!pointerEl) return;
  pointerEl.classList.remove("tap");
  void pointerEl.offsetWidth;
  pointerEl.classList.add("tap");
}
const colors = {
  red: "#ff453a",
  orange: "#ff9f0a",
  yellow: "#ffd60a",
  green: "#30d158",
  blue: "#0a84ff",
  purple: "#bf5af2",
  white: "#ffffff",
};
sky.on("clear", () => document.body.replaceChildren());
// Everything on screen moves along, also marks that are already there.
sky.on("area", (next) => {
  area = next;
  document.body.style.transform =
    next.x || next.y ? `translate(${next.x}px, ${next.y}px)` : "";
});
sky.on("mark", (s, pixel) => {
  if (s.action === "pointer") return movePointer(s, pixel);
  if (s.action === "tap") return tapPointer();
  if (s.action === "numbers") {
    document.body.replaceChildren();
    for (const [i, { x, y }] of s.points.entries()) {
      const badge = add("number");
      badge.style.left = x + "px";
      badge.style.top = y + "px";
      badge.textContent = String(i + 1);
    }
    return;
  }
  const el = add(s.action);
  if (Object.hasOwn(colors, s.color ?? "")) {
    el.style.setProperty("--color-accent", colors[s.color]);
    // Dark words on the light ones.
    if (["yellow", "white", "orange", "green"].includes(s.color))
      el.style.setProperty("--color-text", "#111");
  }
  if (s.action === "box" && s.shape === "circle") el.classList.add("circle");
  const { x, y } = overlayPoint(s, pixel);
  if (s.action === "label") {
    place(el, x, y, 0, 0);
    return placeLabel(el, s, x, y);
  }
  const w = ((s.w || 0) * areaWidth()) / 1000;
  const h = ((s.h || 0) * areaHeight()) / 1000;
  if (s.action === "line") drawLine(el, x, y, w, h);
  else drawBox(el, x, y, w, h);
  if (s.text) placeCaption(el, s.text);
});
