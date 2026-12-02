# Horology Pantograph

A 2D mechanical physics puzzle game set inside an antique brass pocketwatch.

## Phase 01 — Project Foundation

Phase 01 establishes the core architecture and visual identity of **Horology Pantograph** using pure HTML5, CSS3, Vanilla JavaScript (ES Modules), and HTML5 Canvas without external runtime libraries:

- **Responsive Canvas & Viewport**: 16:9 logical coordinate space (`1280 × 720`) with `devicePixelRatio` scaling and resize handling across desktop and mobile screens.
- **Game Loop**: `requestAnimationFrame` loop with separated `update(dt)` and `render()` steps, delta-time clamping, duplicate-loop prevention, and `visibilitychange` tab-safety.
- **Pocketwatch Interior Environment**: Procedural antique brass gears, dark bronze movement plate with perlage graining, chapter ring, oscillating balance wheel with hairspring, ruby jewel bearings, blued steel screws, subtle lighting, and ambient dust motes.
- **Input Foundation**: Keyboard (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `R`, `Escape`, `M`) and mouse/touch position, press, and release tracking in logical canvas coordinates.
- **State Management**: `LOADING`, `MENU`, `PLAYING`, `PAUSED`, `LEVEL_COMPLETE`, and `GAME_OVER` lifecycle states.
- **HUD Foundation**: Level name, timer, score, and puzzle progress areas with mute, restart, and pause controls.

## Project Structure

```text
Horology Pantograph/
├── index.html
├── README.md
├── .gitignore
├── assets/
│   ├── audio/
│   └── images/
├── src/
│   ├── config.js
│   ├── game.js
│   ├── input.js
│   ├── main.js
│   ├── renderer.js
│   └── state.js
└── styles/
    └── main.css
```

## Running Locally

Because the project uses native ES Modules (`<script type="module">`), serve the directory over a local HTTP server rather than opening `index.html` directly via `file://`:

```bash
# Python 3
python -m http.server 8080

# Or Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.
