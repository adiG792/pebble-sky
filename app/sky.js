// The view in setup: still black water, and the rings of a pebble dropped in it.
// They spread a little further with every step.
class Sky {
  constructor(canvas) {
    this.canvas = canvas;
    this.height = this.target = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
    this.last = 0;
    document.addEventListener("visibilitychange", () => this.run());
  }
  climb(to) {
    this.from = this.height;
    this.target = to;
    this.began = performance.now();
    this.run();
  }
  run() {
    if (this.frame || document.hidden) return;
    const step = (time) => {
      this.frame = null;
      if (document.hidden) return;
      // 30 frames a second is enough for slow water.
      if (time - this.last > 30) {
        this.last = time;
        const t = this.still.matches
          ? 1
          : Math.min(1, (time - (this.began ?? 0)) / 1400);
        const ease = 1 - (1 - t) ** 3;
        this.height =
          (this.from ?? 0) + (this.target - (this.from ?? 0)) * ease;
        this.draw(this.still.matches ? 52000 : time);
        if (this.still.matches) return;
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  draw(time) {
    const { canvas, height: up } = this;
    const ratio = Math.min(2, devicePixelRatio) || 1;
    const width = Math.round(720 * ratio);
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(596 * ratio);
    }
    const c = canvas.getContext("2d");
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    let g = c.createLinearGradient(0, 0, 0, 596);
    g.addColorStop(0, "#0d0f15");
    g.addColorStop(1, "#050609");
    c.fillStyle = g;
    c.fillRect(0, 0, 720, 596);
    const [x, y] = [376, 216];
    g = c.createRadialGradient(x, y, 0, x, y, 360);
    g.addColorStop(0, `rgba(139,92,246,${0.15 + up * 0.13})`);
    g.addColorStop(1, "rgba(139,92,246,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 720, 596);
    const rings = 7;
    const reach = 380 + up * 160;
    for (let i = 0; i < rings; i++) {
      const at = (i + ((time / 2600) % 1)) / rings;
      const r = 60 + at * reach;
      c.beginPath();
      c.ellipse(x, y + 26, r, r * 0.46, 0, 0, 2 * Math.PI);
      c.lineWidth = 1.6 - at;
      c.strokeStyle = `rgba(214,206,255,${Math.sin(Math.PI * at) ** 1.4 * 0.2})`;
      c.stroke();
    }
  }
}
