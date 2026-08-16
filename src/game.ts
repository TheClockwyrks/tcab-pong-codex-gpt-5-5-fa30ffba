export type Screen = "title" | "howto" | "countdown" | "playing" | "paused" | "matchover";
export type Mode = "solo" | "versus";
export type Side = "left" | "right";

export const W = 1280;
export const H = 720;
export const DT = 1 / 120;
const PADDLE_W = 16;
const PADDLE_H = 110;
const PADDLE_HALF = 55;
const BALL_R = 11;
const SERVE_SPEED = 520;
const MAX_SPEED = 980;
const HUMAN_SPEED = 720;
const AI_SPEED = 560;
const SPIN_DECAY = Math.pow(0.5, DT / 0.8);

export interface Paddle {
  x: number;
  cy: number;
  vy: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  held: boolean;
  trail: { x: number; y: number; t: number }[];
}

export interface Snapshot {
  version: 1;
  screen: Screen;
  mode: Mode;
  score: { p1: number; p2: number };
  winner: Side | null;
  muted: boolean;
  paddles: { left: { cy: number; vy: number }; right: { cy: number; vy: number } };
  ball: { x: number; y: number; vx: number; vy: number; speed: number; spin: number; held: boolean };
  simTime: number;
}

export class Game {
  screen: Screen = "title";
  previousScreen: Screen = "title";
  mode: Mode = "solo";
  score = { p1: 0, p2: 0 };
  winner: Side | null = null;
  muted = false;
  debug = false;
  menuIndex = 0;
  pauseIndex = 0;
  overIndex = 0;
  simTime = 0;
  countdown = 0;
  serveTo: Side = "left";
  manual = false;
  driverControl = false;
  aiOverride = false;
  heldKeys = new Set<string>();
  rng = mulberry32(1);
  aiMemory: number[] = [];
  audio: ((kind: "paddle" | "bounce" | "score") => void) | null = null;
  events: ("paddle" | "bounce" | "score")[] = [];
  paddles = {
    left: { x: 48, cy: H / 2, vy: 0 },
    right: { x: 1216, cy: H / 2, vy: 0 },
  };
  ball: Ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, held: true, trail: [] };

  reset(options?: { seed?: number }) {
    this.screen = "title";
    this.previousScreen = "title";
    this.mode = "solo";
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.muted = false;
    this.menuIndex = 0;
    this.pauseIndex = 0;
    this.overIndex = 0;
    this.simTime = 0;
    this.countdown = 0;
    this.serveTo = "left";
    this.manual = true;
    this.driverControl = false;
    this.aiOverride = false;
    this.heldKeys.clear();
    this.aiMemory = [];
    this.rng = mulberry32(options?.seed ?? 1);
    this.paddles.left.cy = H / 2;
    this.paddles.right.cy = H / 2;
    this.paddles.left.vy = 0;
    this.paddles.right.vy = 0;
    this.holdBall();
  }

  startMatch(mode: Mode) {
    this.mode = mode;
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.paddles.left.cy = H / 2;
    this.paddles.right.cy = H / 2;
    this.paddles.left.vy = 0;
    this.paddles.right.vy = 0;
    this.serveTo = "left";
    this.beginCountdown();
  }

  beginCountdown() {
    this.screen = "countdown";
    this.countdown = 1;
    this.holdBall();
  }

  holdBall() {
    this.ball.x = W / 2;
    this.ball.y = H / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.spin = 0;
    this.ball.held = true;
    this.ball.trail = [{ x: this.ball.x, y: this.ball.y, t: this.simTime }];
  }

  serve() {
    if (!["countdown", "playing"].includes(this.screen)) return;
    const angle = (this.rng() * 60 - 30) * Math.PI / 180;
    const dir = this.serveTo === "left" ? -1 : 1;
    const vertical = Math.sin(angle);
    this.ball.vx = dir * SERVE_SPEED * Math.cos(angle);
    this.ball.vy = SERVE_SPEED * vertical || 90;
    this.ball.spin = 0;
    this.ball.held = false;
    this.ball.trail = [{ x: this.ball.x, y: this.ball.y, t: this.simTime }];
    this.screen = "playing";
  }

  step(ticks: number) {
    if (!Number.isInteger(ticks) || ticks < 0) throw new Error("step(ticks) requires a non-negative integer");
    this.manual = true;
    for (let i = 0; i < ticks; i += 1) this.fixedStep();
  }

  fixedStep() {
    if (this.screen !== "countdown" && this.screen !== "playing") return;
    this.simTime += DT;
    this.updatePaddles();
    if (this.screen === "countdown") {
      this.countdown -= DT;
      this.holdBall();
      if (this.countdown <= 1e-9) this.serve();
      return;
    }
    this.updateBall();
  }

  updatePaddles() {
    if (!this.driverControl) {
      const leftDir = (this.heldKeys.has("KeyS") || (this.mode === "solo" && this.heldKeys.has("ArrowDown")) ? 1 : 0) -
        (this.heldKeys.has("KeyW") || (this.mode === "solo" && this.heldKeys.has("ArrowUp")) ? 1 : 0);
      this.paddles.left.vy = leftDir * HUMAN_SPEED;
      if (this.mode === "versus") {
        const rightDir = (this.heldKeys.has("ArrowDown") ? 1 : 0) - (this.heldKeys.has("ArrowUp") ? 1 : 0);
        this.paddles.right.vy = rightDir * HUMAN_SPEED;
      } else {
        this.updateAi();
      }
    } else if (this.mode === "solo" && this.aiOverride) {
      this.updateAi();
    }
    for (const p of [this.paddles.left, this.paddles.right]) {
      p.cy = clamp(p.cy + p.vy * DT, PADDLE_HALF, H - PADDLE_HALF);
      if ((p.cy === PADDLE_HALF && p.vy < 0) || (p.cy === H - PADDLE_HALF && p.vy > 0)) p.vy = 0;
    }
  }

  updateAi() {
    const b = this.ball;
    let target = H / 2;
    if (!b.held && b.vx > 0) {
      this.aiMemory.push(b.y);
      const lag = Math.max(1, Math.round(0.12 / DT));
      while (this.aiMemory.length > lag) target = this.aiMemory.shift() ?? b.y;
      if (this.aiMemory.length <= lag) target = this.aiMemory[0] ?? b.y;
    } else {
      this.aiMemory = [];
    }
    const diff = target - this.paddles.right.cy;
    this.paddles.right.vy = Math.abs(diff) < 10 ? 0 : Math.sign(diff) * AI_SPEED;
  }

  updateBall() {
    const b = this.ball;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0 && b.spin !== 0) {
      const nx = -b.vy / speed;
      const ny = b.vx / speed;
      b.vx += nx * b.spin * DT;
      b.vy += ny * b.spin * DT;
      const newSpeed = Math.hypot(b.vx, b.vy);
      if (newSpeed > 0) {
        b.vx = (b.vx / newSpeed) * speed;
        b.vy = (b.vy / newSpeed) * speed;
      }
    }
    b.spin *= SPIN_DECAY;
    const slices = Math.max(1, Math.ceil(speed * DT / 8));
    for (let i = 0; i < slices; i += 1) {
      b.x += (b.vx * DT) / slices;
      b.y += (b.vy * DT) / slices;
      this.resolveCollisions();
    }
    b.trail.push({ x: b.x, y: b.y, t: this.simTime });
    b.trail = b.trail.filter((p) => this.simTime - p.t <= 0.15);
    if (b.x < 0) this.scorePoint("right");
    if (b.x > W) this.scorePoint("left");
  }

  resolveCollisions() {
    const b = this.ball;
    if (b.y - BALL_R < 0) {
      b.y = BALL_R;
      b.vy = Math.abs(b.vy);
      this.emit("bounce");
    }
    if (b.y + BALL_R > H) {
      b.y = H - BALL_R;
      b.vy = -Math.abs(b.vy);
      this.emit("bounce");
    }
    this.resolvePaddle("left");
    this.resolvePaddle("right");
    for (const o of [{ x: 490, y: 220 }, { x: 790, y: 500 }]) this.resolveRect(o.x, o.y, 10, 70, false);
  }

  resolvePaddle(side: Side) {
    const p = this.paddles[side];
    const cx = p.x + PADDLE_W / 2;
    const hit = this.resolveRect(cx, p.cy, PADDLE_W / 2, PADDLE_H / 2, true);
    if (!hit) return;
    if ((side === "left" && this.ball.vx > 0) || (side === "right" && this.ball.vx < 0)) return;
    const offset = clamp((this.ball.y - p.cy) / PADDLE_HALF, -1, 1);
    const theta = offset * 55 * Math.PI / 180;
    const speed = Math.min(Math.hypot(this.ball.vx, this.ball.vy) * 1.04, MAX_SPEED);
    const sign = side === "left" ? 1 : -1;
    this.ball.vx = sign * speed * Math.cos(theta);
    this.ball.vy = speed * Math.sin(theta);
    this.ball.spin = clamp(this.ball.spin + p.vy * 0.85, -900, 900);
    this.ball.x = side === "left" ? p.x + PADDLE_W + BALL_R : p.x - BALL_R;
    this.emit("paddle");
  }

  resolveRect(cx: number, cy: number, hw: number, hh: number, paddle: boolean) {
    const b = this.ball;
    const nearestX = clamp(b.x, cx - hw, cx + hw);
    const nearestY = clamp(b.y, cy - hh, cy + hh);
    const dx = b.x - nearestX;
    const dy = b.y - nearestY;
    if (dx * dx + dy * dy > BALL_R * BALL_R) return false;
    const overlapX = hw + BALL_R - Math.abs(b.x - cx);
    const overlapY = hh + BALL_R - Math.abs(b.y - cy);
    if (overlapX < overlapY) {
      b.x += b.x < cx ? -overlapX : overlapX;
      if (!paddle) b.vx *= -1;
    } else {
      b.y += b.y < cy ? -overlapY : overlapY;
      if (!paddle) b.vy *= -1;
    }
    if (!paddle) this.emit("bounce");
    return true;
  }

  scorePoint(side: Side) {
    if (side === "left") this.score.p1 += 1;
    else this.score.p2 += 1;
    this.emit("score");
    const lead = Math.abs(this.score.p1 - this.score.p2);
    if ((this.score.p1 >= 11 || this.score.p2 >= 11) && lead >= 2) {
      this.winner = this.score.p1 > this.score.p2 ? "left" : "right";
      this.screen = "matchover";
      this.overIndex = 0;
      this.ball.held = true;
      this.ball.vx = 0;
      this.ball.vy = 0;
      return;
    }
    this.serveTo = side === "left" ? "right" : "left";
    this.beginCountdown();
  }

  keyDown(code: string) {
    const wasHeld = this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (!wasHeld) this.handlePress(code);
  }

  keyUp(code: string) {
    this.heldKeys.delete(code);
  }

  press(code: string) {
    this.keyDown(code);
    this.keyUp(code);
  }

  handlePress(code: string) {
    if (code === "KeyM") this.muted = !this.muted;
    if (code === "Backquote") this.debug = !this.debug;
    if ((this.screen === "playing" || this.screen === "countdown") && (code === "Escape" || code === "KeyP")) {
      this.previousScreen = this.screen;
      this.screen = "paused";
      return;
    }
    if (this.screen === "title") {
      if (isUp(code)) this.menuIndex = (this.menuIndex + 2) % 3;
      if (isDown(code)) this.menuIndex = (this.menuIndex + 1) % 3;
      if (isConfirm(code)) {
        if (this.menuIndex === 0) this.startMatch("solo");
        if (this.menuIndex === 1) this.startMatch("versus");
        if (this.menuIndex === 2) this.screen = "howto";
      }
      return;
    }
    if (this.screen === "howto" && (isConfirm(code) || code === "Escape")) this.screen = "title";
    if (this.screen === "paused") {
      if (isUp(code)) this.pauseIndex = (this.pauseIndex + 2) % 3;
      if (isDown(code)) this.pauseIndex = (this.pauseIndex + 1) % 3;
      if (code === "Escape") this.screen = this.previousScreen;
      if (isConfirm(code)) {
        if (this.pauseIndex === 0) this.screen = this.previousScreen;
        if (this.pauseIndex === 1) this.startMatch(this.mode);
        if (this.pauseIndex === 2) this.screen = "title";
      }
    }
    if (this.screen === "matchover") {
      if (isUp(code) || isDown(code)) this.overIndex = this.overIndex === 0 ? 1 : 0;
      if (code === "Escape") this.screen = "title";
      if (isConfirm(code)) this.overIndex === 0 ? this.startMatch(this.mode) : (this.screen = "title");
    }
  }

  setScore(p1: number, p2: number) {
    this.score.p1 = p1;
    this.score.p2 = p2;
  }

  setPaddle(side: Side, state: Partial<{ cy: number; vy: number }>) {
    this.driverControl = true;
    const p = this.paddles[side];
    if (state.cy !== undefined) p.cy = clamp(state.cy, PADDLE_HALF, H - PADDLE_HALF);
    if (state.vy !== undefined) p.vy = state.vy;
  }

  setBall(index: number, state: Partial<Pick<Ball, "x" | "y" | "vx" | "vy" | "spin">>) {
    if (index !== 0) throw new Error("Carom has one ball at index 0");
    this.driverControl = true;
    Object.assign(this.ball, state);
    this.ball.held = false;
    this.screen = this.screen === "countdown" ? "playing" : this.screen;
    this.ball.trail = [{ x: this.ball.x, y: this.ball.y, t: this.simTime }];
  }

  setAiControl(enabled: boolean) {
    this.aiOverride = enabled;
  }

  emit(kind: "paddle" | "bounce" | "score") {
    this.events.push(kind);
    if (this.audio) this.audio(kind);
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  snapshot(): Snapshot {
    return {
      version: 1,
      screen: this.screen,
      mode: this.mode,
      score: { ...this.score },
      winner: this.winner,
      muted: this.muted,
      paddles: {
        left: { cy: this.paddles.left.cy, vy: this.paddles.left.vy },
        right: { cy: this.paddles.right.cy, vy: this.paddles.right.vy },
      },
      ball: {
        x: this.ball.x,
        y: this.ball.y,
        vx: this.ball.vx,
        vy: this.ball.vy,
        speed: Math.hypot(this.ball.vx, this.ball.vy),
        spin: this.ball.spin,
        held: this.ball.held,
      },
      simTime: this.simTime,
    };
  }
}

function isUp(code: string) { return code === "ArrowUp" || code === "KeyW"; }
function isDown(code: string) { return code === "ArrowDown" || code === "KeyS"; }
function isConfirm(code: string) { return code === "Enter" || code === "Space"; }
export function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
