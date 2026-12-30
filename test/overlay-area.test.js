const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createContext, runInContext } = require("node:vm");
const { overlayArea } = require("../app/overlay-area");
const main = readFileSync(require.resolve("../app/main"), "utf8");

// The real drawing scripts, with just enough of a page to say where every mark
// ends up on the screen.
function page(window) {
  const heard = {};
  const body = {
    style: {},
    children: [],
    append: (...nodes) => body.children.push(...nodes),
    replaceChildren: () => (body.children = []),
  };
  const element = () => {
    const children = [];
    return {
      style: { setProperty() {} },
      classList: { add() {}, toggle() {}, remove() {} },
      children,
      isConnected: true,
      offsetWidth: 80,
      offsetHeight: 24,
      clientLeft: 0,
      clientTop: 0,
      append: (...nodes) => children.push(...nodes),
      replaceChildren: (...nodes) => children.splice(0, Infinity, ...nodes),
      setAttribute() {},
      get offsetLeft() {
        return parseFloat(this.style.left);
      },
      get offsetTop() {
        return parseFloat(this.style.top);
      },
    };
  };
  const sandbox = createContext({
    navigator: { platform: "MacIntel" },
    document: {
      documentElement: element(),
      body,
      createElement: element,
      createElementNS: element,
    },
    innerWidth: window.width,
    innerHeight: window.height,
    devicePixelRatio: 2,
    sky: { on: (name, fn) => (heard[name] = fn) },
  });
  for (const file of ["label.js", "overlay.js"])
    runInContext(
      readFileSync(require.resolve("../app/" + file), "utf8"),
      sandbox,
    );
  const moved = () =>
    /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/
      .exec(body.style.transform ?? "")
      ?.slice(1)
      .map(Number) ?? [0, 0];
  const place = (left, top) => {
    const [x, y] = moved();
    return [
      Math.round(window.x + x + parseFloat(left)),
      Math.round(window.y + y + parseFloat(top)),
    ];
  };
  return {
    heard,
    last: () => body.children.at(-1),
    at: (el) => place(el.style.left, el.style.top),
    pointer: (el) =>
      place(...el.style.transform.match(/-?[\d.]+(?=px)/g).slice(0, 2)),
  };
}

// 1710 by 1112 with a menu bar of 39 is the Mac where the marks were too low.
// On the second display, macOS put the window left of where it was asked too.
for (const [name, display, window] of [
  ["where it was asked", [0, 0, 1710, 1112], [0, 0, 1710, 1112]],
  ["below the menu bar", [0, 0, 1710, 1112], [0, 39, 1710, 1112]],
  ["below it and shorter", [0, 0, 1710, 1112], [0, 39, 1710, 1073]],
  [
    "off on a second display",
    [1710, -200, 1920, 1080],
    [1700, -175, 1920, 1080],
  ],
]) {
  test(`marks sit on their target when the overlay is ${name}`, () => {
    const box = ([x, y, width, height]) => ({ x, y, width, height });
    const [screen, real] = [box(display), box(window)];
    const { heard, last, at, pointer } = page(real);
    heard.area(overlayArea(screen, real));
    // A row like “Displays” in System Settings, on a scale of 1000.
    const step = { x: 24.6, y: 549.5, w: 119, h: 32 };
    const x = screen.x + (step.x * screen.width) / 1000;
    const y = screen.y + (step.y * screen.height) / 1000;
    heard.mark({ ...step, action: "box", text: "Click Displays" });
    // A box starts 10 outside of what it marks.
    assert.deepEqual(at(last()), [Math.round(x - 10), Math.round(y - 10)]);
    assert.equal(
      Math.round(parseFloat(last().style.height)),
      Math.round((step.h * screen.height) / 1000 + 20),
    );
    heard.mark({ ...step, action: "line" });
    assert.deepEqual(at(last()), [Math.round(x), Math.round(y)]);
    heard.mark({ ...step, action: "label", text: "Here" });
    assert.deepEqual(at(last()), [Math.round(x), Math.round(y)]);
    heard.mark({ ...step, action: "pointer" });
    assert.deepEqual(pointer(last()), [Math.round(x), Math.round(y)]);
    // Numbers come as places on the display already.
    heard.mark({ action: "numbers", points: [{ x: 300, y: 500 }] });
    assert.deepEqual(at(last()), [screen.x + 300, screen.y + 500]);
  });
}

test("marks that are already there move along when macOS moves the window late", () => {
  const screen = { x: 0, y: 0, width: 1710, height: 1112 };
  const real = { ...screen };
  const { heard, last, at } = page(real);
  heard.area(overlayArea(screen, real));
  heard.mark({ action: "line", x: 100, y: 500, w: 100, h: 0 });
  assert.deepEqual(at(last()), [171, 556]);
  real.y = 39;
  heard.area(overlayArea(screen, real));
  assert.deepEqual(at(last()), [171, 556]);
});

// The part of the main process that decides where the overlay goes.
function overlayIn(platform, place) {
  const sent = [];
  const events = {};
  let bounds;
  const overlay = {
    isDestroyed: () => false,
    isVisible: () => true,
    getBounds: () => ({ ...bounds }),
    setBounds: (next) => (bounds = place(next)),
    showInactive() {},
    on: (name, fn) => (events[name] = fn),
    webContents: { send: (...message) => sent.push(message) },
  };
  const from = main.indexOf("let covered, aligned;");
  const to = main.indexOf("// Pebble's own pointer glides", from);
  const sandbox = createContext({
    overlay,
    overlayArea,
    mac: platform === "darwin",
    windows: platform === "win32",
    multiple: () => false,
    monitorPixels: (display) => display.bounds,
    gridPoint: (_, step) => step,
    sendMark: (step) => sent.push(["mark", step.action]),
    shared: () => ({ bounds: { x: 0, y: 0, width: 1710, height: 1112 } }),
    clearTimeout() {},
    setTimeout() {},
    clearMarks: 0,
    pointerTimer: 0,
    clearOverlay() {},
  });
  runInContext(main.slice(from, to) + "\nthis.align = alignOverlay;", sandbox);
  overlay.setBounds({ x: 1, y: 1, width: 1, height: 1 });
  return { sandbox, sent, events, move: (next) => (bounds = next) };
}

test("a Mac tells the overlay how far below the menu bar it ended up", () => {
  const { sandbox, sent, move } = overlayIn("darwin", (wanted) => ({
    ...wanted,
    y: Math.max(39, wanted.y),
  }));
  runInContext('mark({ action: "box" })', sandbox);
  // Before the mark, or it would jump.
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [
    ["area", { x: 0, y: -39, width: 1710, height: 1112 }],
    ["mark", "box"],
  ]);
  // It only says so again when that changed.
  sandbox.align();
  assert.equal(sent.length, 2);
  move({ x: 0, y: 0, width: 1710, height: 1112 });
  sandbox.align();
  assert.equal(sent.at(-1)[1].y, 0);
});

test("Windows and Linux draw the way they did", () => {
  for (const platform of ["win32", "linux"]) {
    const { sandbox, sent } = overlayIn(platform, (wanted) => wanted);
    runInContext('mark({ action: "box" })', sandbox);
    sandbox.align();
    assert.deepEqual(sent, [["mark", "box"]]);
  }
});

test("macOS is asked to leave the overlay where it belongs, and is watched", () => {
  const start = main.indexOf('overlay = windowFor("overlay"');
  const made = main.slice(start, main.indexOf("if (windows)", start));
  assert.match(made, /mac && \{ enableLargerThanScreen: true \}/);
  assert.match(made, /"move", "resize"/);
  // An option only works on a window without a frame.
  assert.match(main, /function windowFor[\s\S]{0,200}frame: false/);
});
