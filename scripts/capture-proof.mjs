import { chromium } from "playwright";
import { mkdir, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const dist = resolve(root, "dist");
const proof = resolve(root, "proof");
await mkdir(proof, { recursive: true });

const server = spawn("npm", ["run", "preview", "--", "--port", "4173"], {
  cwd: root,
  stdio: "ignore",
  detached: false,
});
await waitForServer("http://127.0.0.1:4173");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
await page.screenshot({ path: resolve(proof, "title.png") });

await page.evaluate(() => {
  window.__carom.reset({ seed: 7 });
  window.__carom.startMatch("versus");
  window.__carom.serve();
  window.__carom.setPaddle("left", { cy: 360, vy: 720 });
  window.__carom.setPaddle("right", { cy: 335, vy: -720 });
  window.__carom.setBall(0, { x: 620, y: 365, vx: 780, vy: -120, spin: 650 });
  window.__carom.step(28);
});
await page.screenshot({ path: resolve(proof, "gameplay.png") });

await page.evaluate(() => {
  window.__carom.setScore(10, 9);
  window.__carom.setBall(0, { x: 1278, y: 360, vx: 600, vy: 0, spin: 0 });
  window.__carom.step(4);
});
await page.screenshot({ path: resolve(proof, "game-over.png") });

const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  recordVideo: { dir: proof, size: { width: 1280, height: 720 } },
});
const videoPage = await context.newPage();
await videoPage.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
await videoPage.evaluate(() => {
  window.__carom.reset({ seed: 12 });
  window.__carom.startMatch("versus");
  window.__carom.serve();
  window.__carom.setPaddle("left", { cy: 360, vy: 520 });
  window.__carom.setPaddle("right", { cy: 360, vy: -520 });
  window.__carom.setBall(0, { x: 76, y: 350, vx: 640, vy: 80, spin: 350 });
  window.__carom.setAutoStep(true);
});
await videoPage.waitForTimeout(3500);
const video = videoPage.video();
await context.close();
if (video) await rename(await video.path(), resolve(proof, "rally.webm"));
await browser.close();
server.kill("SIGTERM");

async function waitForServer(url) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
    }
  }
  throw new Error(`Timed out waiting for ${url}`);
}
