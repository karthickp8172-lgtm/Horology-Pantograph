# Horology Pantograph (`v1.0.0`)

*The Art of Mechanical Precision* — A 2D mechanical physics and precision-tracing puzzle game built with HTML5 Canvas, Vanilla JavaScript (ES Modules), CSS3, and Web Audio API.

Steer hinged antique brass pantographs (evolving from a 2-node parallelogram to a 6-node grand horology mechanism), scale miniature horological templates onto giant clockwork dials, survive flooding chambers and mechanical hazards, and synchronize **The Grand Horology – Master of Time**.

---

## Core Gameplay Mechanics

- **Real-Time Pantograph Kinematics (`src/pantograph.js`)**: Exact closed-form two-link inverse kinematics (`solveTwoLinkIK`) across 2-, 3-, 4-, 5-, and 6-node Scheiner linkages with fixed primary arm lengths, collinear anchor–input–output projection (`1.50×`–`3.00×`), boundary clamping, and smooth exponential target follow.
- **Precision Blueprint Tracing (`src/blueprint.js`, `src/tracing.js`)**: Toggle drawing (`Space`) independently from movement so you can reposition freely without stray ink. Evaluates segment coverage, missing sections, excessive off-path deviation, endpoint precision, and accuracy penalties.
- **Environmental & Clockwork Hazards (`src/hazards.js`)**: Delta-time-driven rising flood tides (submerging lower control levers and control hubs), multi-pattern slipping mainspring coils (`linear`, `arc`, `orbital`, `figure_eight`, `zigzag`), rotating gear barriers, sliding brass blocks, pendulum hammers, rotating clockwork arms, and moving platform lifts with pre-hazard visual/audio warnings and `2.2s` collision cooldowns.
- **Scoring, Stars & Progression (`src/progress.js`)**: Combines completion base, accuracy bonus, endpoint precision, speed bonus, limited-correction bonus, and Level 5 survival bonus:
  - **1★**: Complete the challenge at or above the required accuracy target.
  - **2★**: Achieve **≥ 90%** accuracy.
  - **3★**: Achieve **≥ 97%** accuracy within the blueprint par time.

---

## Five Playable Levels & Finales

1. **Level 1 — The First Tick (`Easy`, 2-Node Pantograph)**  
   Five progressive introductory blueprints (*The Simple Gear*, *The Clock Hand*, *The Brass Key*, *The Twin Cog*, *The First Mechanism*) inside an antique pocketwatch movement plate.
2. **Level 2 — The Rising Chamber (`Normal`, 3-Node Pantograph)**  
   Three challenges (*The Chamber Dial*, *The Floodgate Symbol*, *The Rising Master Gear*) featuring the 10-second repeating rising-water cycle and linear slipping mainspring coils.
3. **Level 3 — The Coilworks Labyrinth (`Medium-Hard`, 4-Node Pantograph)**  
   Three challenges (*The Gear Bridge*, *The Mechanical Compass*, *The Coilworks Emblem*) plus a three-section boss challenge (*The Master Coilworks Blueprint*) with rotating gear barriers, sliding brass blocks, pendulum hammers, and clockwork arms.
4. **Level 4 — The Flooded Orrery (`Hard`, 5-Node Pantograph)**  
   Three astronomical blueprints (*Orrery Outer Ring*, *Celestial Gear Map*, *Flooded Orrery Symbol*) plus the three-stage finale (*The Drowned Celestial Masterpiece*) with faster flood cycles, handle submergence detection, and twin opposing hammers.
5. **Level 5 — The Grand Horology (`Master` & `Finale`, 6-Node Pantograph)**  
   Three extreme-survival blueprints (*Master Gear Foundation*, *The Mechanical Universe*, *Grand Horology Seal*) featuring variable multi-surge flood waves, five mainspring coil patterns, moving platform lifts, and dynamic speed scaling (`Tier I`–`IV`), culminating in **The Grand Horology – Master of Time** three-stage final mission (*Stage 1: The Eternal Gear → Stage 2: The Drowning Clock → Stage 3: The Master of Time*).

---

## Controls

| Action | Mouse / Touch | Keyboard |
| :--- | :--- | :--- |
| Steer Pantograph Input | Drag brass **INPUT** handle | `Arrow Keys` or `W` `A` `S` `D` |
| Toggle Drawing Ink | Click **Draw: Standby/Active** (or chamber lever) | `Space` |
| Adjust Scale (`1.50×`–`3.00×`) | HUD `-` / `+` buttons (or chamber levers) | `[` / `]` or `-` / `=` |
| Clear Active Trace | Click **Clear Trace** (or Reset lever) | `C` |
| Evaluate / Submit Trace | Click **Check Trace** | `Enter` |
| Pause / Resume | HUD **Pause** button | `Esc` |
| Restart Challenge | HUD **Restart** button | `R` |
| Mute Sound Effects | HUD **Sound** button | `M` |

---

## Running Locally

Horology Pantograph uses native browser ES Modules and requires no build tool or bundler. Serve the repository root over any local static HTTP server:

```bash
# Python 3
python -m http.server 8080

# Or Node.js
npx serve .
```

Then open `http://localhost:8080` in modern **Google Chrome** or **Microsoft Edge**.

---

## Features & Settings

- **Persistent Save Data (`localStorage`)**: Saves sequential level/challenge unlocks, best accuracy, highest scores, earned gear stars, best completion times, bonus objectives, and `MASTER OF TIME` campaign completion (`horology_pantograph_progress_v1`).
- **Audio & Display Settings**: Adjustable Sound Effects Volume, Music Volume preference, Fullscreen toggle (`horology_pantograph_settings_v1`), and instant Mute (`M`), synthesized cleanly via the Web Audio API without external audio dependencies.
- **Responsive Viewport**: Fixed `1280 × 720` logical coordinate arena scaled smoothly with `devicePixelRatio` clamping and offscreen layer caching for steady frame pacing across desktop and mobile viewports.

---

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
│   ├── blueprint.js   # Blueprint shapes, scaling projection & Finale sections
│   ├── config.js      # v1.0.0 constants, level configs, hazards & palette
│   ├── game.js        # Main RAF loop, input/state coordination, HUD & scoring
│   ├── hazards.js     # Water cycles, 5-pattern coils & 5 obstacle types
│   ├── input.js       # Pointer, touch & keyboard normalization
│   ├── main.js        # DOM bootstrap entry point
│   ├── menu.js        # Main menu, Level Select, Challenge Select & Settings UI
│   ├── pantograph.js  # Pure 2D 2..6-node Scheiner linkage kinematics
│   ├── progress.js    # Star ratings, score breakdown & localStorage saves
│   ├── renderer.js    # Layered HTML5 Canvas renderer & offscreen caches
│   ├── settings.js    # Settings persistence & Web Audio SFX synthesizer
│   ├── state.js       # Lifecycle state machine
│   └── tracing.js     # Distance-based trace evaluation & section metrics
└── styles/
    └── main.css       # Responsive HUD, antique brass menus & overlays
```
