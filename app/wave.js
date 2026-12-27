// The voice shape: round bars that rise with the real microphone level.
function drawWave(canvas, level, time) {
  const ratio = Math.min(2, devicePixelRatio) || 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return;
  if (canvas.width !== Math.round(width * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const bar = Math.max(2, Math.min(4, height / 9));
  const count = Math.max(3, Math.floor((width + bar) / (bar * 2.1)));
  const gap = (width - bar) / (count - 1);
  context.lineWidth = bar;
  context.lineCap = "round";
  context.strokeStyle =
    getComputedStyle(canvas).getPropertyValue("--color-text");
  context.beginPath();
  for (let i = 0; i < count; i++) {
    // Tallest in the middle. Two slow waves keep neighbors from matching.
    const middle = Math.sin((Math.PI * (i + 0.5)) / count) ** 0.8;
    const move =
      0.55 +
      0.3 * Math.sin(time / 130 + i * 1.7) +
      0.15 * Math.sin(time / 71 - i * 2.3);
    const tall = (height - bar - 1) * middle * (0.08 + level * 0.92 * move);
    const x = bar / 2 + i * gap;
    context.moveTo(x, (height - tall) / 2);
    context.lineTo(x, (height + tall) / 2 + 0.01);
  }
  context.stroke();
}
// Draws only while the canvas is on screen. Levels arrive with the audio.
class Wave {
  constructor(canvas) {
    this.canvas = canvas;
    this.level = this.target = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
  }
  set(level) {
    this.target = Math.max(0, Math.min(1, level));
  }
  start() {
    if (this.frame) return;
    const step = (time) => {
      this.level += (this.target - this.level) * 0.22;
      drawWave(this.canvas, this.level, this.still.matches ? 0 : time);
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.level = this.target = 0;
  }
}
// A view can start between samples of a larger buffer. Only its own complete
// PCM16 samples belong to the microphone block.
function measureAudio(bytes) {
  const view = ArrayBuffer.isView(bytes)
    ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new DataView(bytes);
  const count = Math.floor(view.byteLength / 2);
  let power = 0;
  for (let i = 0; i < count; i++) power += view.getInt16(2 * i, true) ** 2;
  const mean = count ? power / count : 0;
  // Speech sits between about -50 and -15 dB. Map that range to the bars.
  const db = 10 * Math.log10(mean / 2 ** 30 + 1e-9);
  return { mean, level: Math.max(0, Math.min(1, (db + 52) / 36)) };
}
function loudness(bytes) {
  return measureAudio(bytes).level;
}
if (typeof module !== "undefined") module.exports = { loudness, measureAudio };
