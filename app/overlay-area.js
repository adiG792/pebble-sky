// Where a display is inside the window that draws on it. macOS can put that
// window lower than asked, below the menu bar. Drawn from the window's own corner,
// every mark would then sit that much below what it points at.
const overlayArea = (display, window) => ({
  x: display.x - window.x,
  y: display.y - window.y,
  width: display.width,
  height: display.height,
});
module.exports = { overlayArea };
