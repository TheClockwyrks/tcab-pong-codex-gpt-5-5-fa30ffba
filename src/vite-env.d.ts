/// <reference types="vite/client" />

interface Window {
  __carom: {
    version: 1;
    reset(options?: { seed?: number }): void;
    step(ticks: number): void;
    setAutoStep(enabled: boolean): void;
    snapshot(): import("./game").Snapshot;
    startMatch(mode: "solo" | "versus"): void;
    serve(): void;
    setScore(p1: number, p2: number): void;
    setPaddle(side: "left" | "right", state: { cy?: number; vy?: number }): void;
    setBall(index: number, state: { x?: number; y?: number; vx?: number; vy?: number; spin?: number }): void;
    setAiControl(enabled: boolean): void;
    keyDown(code: string): void;
    keyUp(code: string): void;
    press(code: string): void;
  };
}
