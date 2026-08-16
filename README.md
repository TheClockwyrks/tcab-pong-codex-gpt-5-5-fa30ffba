# Carom

Carom is a neon top-down paddle duel that runs entirely in the browser. Two paddles, one ball, and two fixed obstacles create a fast bank-shot game where paddle motion adds spin and bends the ball's path.

## Install

```sh
npm ci
```

## Development

```sh
npm run dev
```

Open the local Vite URL in a browser.

## Production Build

```sh
npm run build
```

The static site is emitted to `dist/` with `dist/index.html` as the entry point. It can be served as-is by any static file server.

## Controls

- Menus: `W`/`S` or `Up`/`Down` moves selection, `Enter` or `Space` confirms, `Esc` goes back.
- Solo: `W`/`S` or `Up`/`Down` moves player one. The right paddle is AI-controlled.
- Versus: `W`/`S` moves player one, `Up`/`Down` moves player two.
- Match controls: `P` or `Esc` pauses, `M` toggles mute, backtick toggles the debug overlay.

The `window.__carom` API exposes deterministic reset, manual stepping, setup controls, keyboard injection, and snapshots for automation.
