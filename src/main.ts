import "./style.css";
import { DT, Game, H, W } from "./game";

const canvas = document.querySelector<HTMLCanvasElement>("#game");
if (!canvas) throw new Error("Missing game canvas");
const maybeCtx = canvas.getContext("2d");
if (!maybeCtx) throw new Error("Canvas 2D is unavailable");
const ctx = maybeCtx;

const game = new Game();
let last = performance.now();
let acc = 0;
let audioCtx: AudioContext | null = null;
const font = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";
const menuItems = ["SOLO", "VERSUS", "HOW TO PLAY"];
const pauseItems = ["RESUME", "RESTART", "QUIT TO MENU"];
const overItems = ["PLAY AGAIN", "MENU"];

game.audio = (kind) => {
  if (game.muted || !audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const spec = {
    paddle: [540, 0.045, "square"],
    bounce: [250, 0.035, "triangle"],
    score: [120, 0.16, "sawtooth"],
  }[kind] as [number, number, OscillatorType];
  osc.type = spec[2];
  osc.frequency.setValueAtTime(spec[0], now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, now + spec[1]);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + spec[1] + 0.02);
};

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
  ensureAudio();
  game.keyDown(e.code);
});
window.addEventListener("keyup", (e) => game.keyUp(e.code));
window.addEventListener("pointerdown", ensureAudio);

function ensureAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  void audioCtx.resume();
}

Object.assign(window, {
  __carom: {
    version: 1,
    reset: (options?: { seed?: number }) => game.reset(options),
    step: (ticks: number) => game.step(ticks),
    setAutoStep: (enabled: boolean) => { game.manual = !enabled; },
    snapshot: () => game.snapshot(),
    startMatch: (mode: "solo" | "versus") => game.startMatch(mode),
    serve: () => game.serve(),
    setScore: (p1: number, p2: number) => game.setScore(p1, p2),
    setPaddle: (side: "left" | "right", state: { cy?: number; vy?: number }) => game.setPaddle(side, state),
    setBall: (index: number, state: { x?: number; y?: number; vx?: number; vy?: number; spin?: number }) => game.setBall(index, state),
    setAiControl: (enabled: boolean) => game.setAiControl(enabled),
    keyDown: (code: string) => game.keyDown(code),
    keyUp: (code: string) => game.keyUp(code),
    press: (code: string) => game.press(code),
  },
});

requestAnimationFrame(loop);

function loop(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!game.manual) {
    acc += elapsed;
    while (acc >= DT) {
      game.fixedStep();
      acc -= DT;
    }
  }
  render();
  requestAnimationFrame(loop);
}

function render() {
  ctx.clearRect(0, 0, W, H);
  drawField();
  if (game.screen === "title") drawTitle();
  if (game.screen === "howto") drawHowTo();
  if (["countdown", "playing", "paused", "matchover"].includes(game.screen)) {
    drawHud();
    if (game.screen === "countdown") drawCountdown();
    if (game.screen === "paused") drawPause();
    if (game.screen === "matchover") drawMatchOver();
  }
  if (game.debug) drawDebug();
}

function drawField() {
  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, W, H);
  const grd = ctx.createRadialGradient(W / 2, H / 2, 90, W / 2, H / 2, 640);
  grd.addColorStop(0, "rgba(36,48,68,.35)");
  grd.addColorStop(1, "rgba(11,14,20,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#243044";
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 22]);
  ctx.beginPath();
  ctx.moveTo(640, 28);
  ctx.lineTo(640, 692);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(138,148,166,.2)";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 1240, 680);
  drawObstacle(490, 220);
  drawObstacle(790, 500);
  drawPaddle(game.paddles.left.x, game.paddles.left.cy, "#3ae7c4");
  drawPaddle(game.paddles.right.x, game.paddles.right.cy, "#ff5c8a");
  drawTrail();
  glow("#f2f5f7", 18, () => {
    ctx.fillStyle = "#f2f5f7";
    ctx.beginPath();
    ctx.arc(game.ball.x, game.ball.y, 11, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawPaddle(x: number, cy: number, color: string) {
  glow(color, 18, () => {
    ctx.fillStyle = color;
    roundRect(x, cy - 55, 16, 110, 8);
    ctx.fill();
  });
}

function drawObstacle(x: number, y: number) {
  glow("#ffb454", 16, () => {
    ctx.fillStyle = "#ffb454";
    roundRect(x - 10, y - 70, 20, 140, 8);
    ctx.fill();
  });
}

function drawTrail() {
  const points = game.ball.trail;
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const parts = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let j = 0; j < parts; j += 1) {
      const t0 = j / parts;
      const t1 = (j + 1) / parts;
      const x0 = a.x + (b.x - a.x) * t0;
      const y0 = a.y + (b.y - a.y) * t0;
      const x1 = a.x + (b.x - a.x) * t1;
      const y1 = a.y + (b.y - a.y) * t1;
      const time = a.t + (b.t - a.t) * t1;
      const age = (game.simTime - time) / 0.15;
      const alpha = Math.max(0, 1 - age);
      ctx.strokeStyle = `rgba(242,245,247,${0.72 * alpha})`;
      ctx.lineWidth = 1 + 14 * alpha;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  const newest = points[points.length - 1];
  ctx.fillStyle = "rgba(242,245,247,.72)";
  ctx.beginPath();
  ctx.arc(newest.x, newest.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHud() {
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = `76px ${font}`;
  ctx.fillStyle = "#e6edf3";
  ctx.fillText(String(game.score.p1), 520, 36);
  ctx.fillText(String(game.score.p2), 760, 36);
  ctx.textAlign = "left";
  ctx.font = `20px ${font}`;
  ctx.fillStyle = "#8a94a6";
  ctx.fillText(game.mode.toUpperCase(), 34, 32);
  ctx.textAlign = "right";
  ctx.fillText(game.muted ? "MUTED" : "SOUND", 1246, 32);
}

function drawTitle() {
  drawDim();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e6edf3";
  ctx.font = `112px ${font}`;
  ctx.fillText("CAROM", 640, 185);
  ctx.font = `24px ${font}`;
  ctx.fillStyle = "#8a94a6";
  ctx.fillText("NEON PADDLE DUEL", 640, 255);
  drawMenu(menuItems, game.menuIndex, 640, 360);
}

function drawHowTo() {
  drawDim();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e6edf3";
  ctx.font = `54px ${font}`;
  ctx.fillText("HOW TO PLAY", 640, 120);
  ctx.font = `24px ${font}`;
  ctx.fillStyle = "#e6edf3";
  const lines = [
    "SOLO: W/S or ARROWS move the left paddle.",
    "VERSUS: W/S moves left. ARROWS moves right.",
    "Strike while moving to add spin and bend the trail.",
    "Bank shots around the amber obstacles. First to 11, win by 2.",
    "P or ESC pauses. M toggles sound. ENTER returns.",
  ];
  lines.forEach((line, i) => ctx.fillText(line, 640, 225 + i * 46));
}

function drawCountdown() {
  drawDim(0.25);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e6edf3";
  ctx.font = `88px ${font}`;
  ctx.fillText(Math.max(1, Math.ceil(game.countdown)).toString(), 640, 360);
}

function drawPause() {
  drawDim();
  ctx.textAlign = "center";
  ctx.fillStyle = "#e6edf3";
  ctx.font = `60px ${font}`;
  ctx.fillText("PAUSED", 640, 230);
  drawMenu(pauseItems, game.pauseIndex, 640, 340);
}

function drawMatchOver() {
  drawDim();
  ctx.textAlign = "center";
  ctx.fillStyle = "#e6edf3";
  ctx.font = `58px ${font}`;
  ctx.fillText(`${game.winner === "left" ? "PLAYER ONE" : game.mode === "solo" ? "AI" : "PLAYER TWO"} WINS`, 640, 210);
  ctx.font = `34px ${font}`;
  ctx.fillStyle = "#8a94a6";
  ctx.fillText(`FINAL ${game.score.p1} - ${game.score.p2}`, 640, 275);
  drawMenu(overItems, game.overIndex, 640, 385);
}

function drawMenu(items: string[], index: number, x: number, y: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `34px ${font}`;
  items.forEach((item, i) => {
    const selected = i === index;
    ctx.fillStyle = selected ? "#3ae7c4" : "#e6edf3";
    ctx.shadowColor = selected ? "#3ae7c4" : "transparent";
    ctx.shadowBlur = selected ? 18 : 0;
    ctx.fillText(`${selected ? "> " : "  "}${item}${selected ? " <" : "  "}`, x, y + i * 58);
  });
  ctx.shadowBlur = 0;
}

function drawDebug() {
  const s = game.snapshot();
  const lines = [
    `screen ${s.screen}  mode ${s.mode}  score ${s.score.p1}-${s.score.p2}`,
    `ball x ${s.ball.x.toFixed(1)} y ${s.ball.y.toFixed(1)} vx ${s.ball.vx.toFixed(1)} vy ${s.ball.vy.toFixed(1)} speed ${s.ball.speed.toFixed(1)} spin ${s.ball.spin.toFixed(1)}`,
    `left cy ${s.paddles.left.cy.toFixed(1)} vy ${s.paddles.left.vy.toFixed(1)}`,
    `right cy ${s.paddles.right.cy.toFixed(1)} vy ${s.paddles.right.vy.toFixed(1)}`,
    `muted ${s.muted} sim ${s.simTime.toFixed(3)}`,
  ];
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.72)";
  ctx.fillRect(24, 566, 850, 126);
  ctx.font = `16px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#e6edf3";
  lines.forEach((line, i) => ctx.fillText(line, 38, 580 + i * 22));
  ctx.restore();
}

function drawDim(alpha = 0.62) {
  ctx.fillStyle = `rgba(11,14,20,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function glow(color: string, blur: number, draw: () => void) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  draw();
  ctx.restore();
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
