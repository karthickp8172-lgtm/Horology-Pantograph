# Horology Pantograph

*The Art of Mechanical Precision* — A 2D mechanical physics puzzle game set inside an antique brass pocketwatch.

## Phase 01 — Project Foundation

- **Responsive Canvas & Viewport**: `1280 × 720` logical coordinate space with uniform contain scaling and `devicePixelRatio` support across desktop and mobile screens.
- **Game Loop**: Single `requestAnimationFrame` loop with separated `update(dt)` and `render()` steps, delta-time clamping, duplicate-loop prevention, and `visibilitychange` tab-safety.
- **Pocketwatch Interior Environment**: Procedural antique brass gears, dark bronze movement plate with perlage graining, chapter ring, oscillating balance wheel, ruby jewel bearings, blued steel screws, subtle lighting, and ambient dust motes.
- **Input & State Foundation**: Keyboard (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `R`, `Escape`, `M`) and mouse/touch input tracking with `LOADING`, `MENU`, `PLAYING`, `PAUSED`, `LEVEL_COMPLETE`, and `GAME_OVER` states plus HUD layout.

## Phase 02 — Professional Main Menu

- **Main Menu & Navigation**: Polished `HOROLOGY PANTOGRAPH` title screen (`PLAY`, `LEVEL SELECT`, `HOW TO PLAY`, `SETTINGS`, `CREDITS`) integrated with `GameState.MENU`.
- **Animated Clockwork Background**: Moving Breguet-style hour, minute, and sweep second hands alongside rotating decorative gears, golden atmospheric lighting, and subtle particles.
- **Sub-Screens**:
  - **Level Select**: Entry point for Caliber I and upcoming chamber placeholders.
  - **How to Play**: Introductory mechanics guide.
  - **Settings**: Functional Music Volume, Sound Effects Volume, and Fullscreen toggle persisted in `localStorage`.
  - **Credits**: Game overview and technology summary.

## Phase 03 — Pantograph Physics Engine

- **Kinematic Linkage Engine (`src/pantograph.js`)**: Pure 2D Scheiner parallelogram pantograph solver decoupled from rendering, keeping fixed primary arm lengths, collinear anchor–input–output alignment, boundary clamping, and extensibility for 4-, 5-, and 6-node topologies.
- **Controls & Scaling**: Click-and-drag the miniature input handle with mouse/touch or move via Arrow/WASD keys, and adjust scale ratio (`1.50×`–`3.00×`) via HUD buttons or `[`/`]` (`-`/`=`) keys.
- **Visual Feedback**: Antique brass graduated arms, pivot pins, bolted anchor pedestal, highlighted input stylus, enlarged output tracing nib, and dual drafting trails.

## Phase 04 — Blueprint Tracing System

- **Blueprint System (`src/blueprint.js`)**: Reusable pattern definitions supporting lines, polylines, polygons, circles, and arcs across five blueprint templates, rendering both a miniature reference plate and an enlarged target drawing area.
- **Tracing & Accuracy (`src/tracing.js`)**: Explicit Draw activation (`Space` or `Draw: Standby/Active` button) prevents accidental drawing while repositioning; records output strokes, calculates segment-based coverage progress and live accuracy percentage, detects missing sections and off-path strokes, and evaluates `LEVEL_COMPLETE` / retry (`GAME_OVER`).

## Phase 05 — Level 1: The First Tick

- **Playable Level 1 (`LEVEL_1_CONFIG`)**: *The First Tick* (Easy) inside the antique pocketwatch gear chamber, requiring `>= 80%` accuracy to synchronize the escapement crest.
- **Level Flow & States**: Adds `LEVEL_INTRO` pre-play instructions, live objective banner, `PAUSED`, `LEVEL_COMPLETE` (displaying final accuracy, 1–3 mechanical gear stars, `Replay Level`, `Continue`, and `Return to Menu`), and `GAME_OVER` retry state.
- **Progress Persistence (`src/progress.js`)**: Saves Level 1 completion, best accuracy, best gear stars, and best time in `localStorage` without overwriting prior records on restart.

## Phase 06 — Level 1: Blueprint Challenges

- **Five Sequential Blueprint Challenges (`src/blueprint.js`)**: *The Simple Gear*, *The Clock Hand*, *The Brass Key*, *The Twin Cog*, and *The First Mechanism*, scaling progressively in geometry, path length, reference sample count, tolerance, and required accuracy (`80%`–`88%`).
- **Challenge Selection & Progress Screen (`src/menu.js`)**: Five antique-brass challenge cards displaying dynamic SVG blueprint previews, difficulty badges, completion status, best accuracy, best score, and earned gear stars (`0/15` total).
- **Scoring Breakdown & Sequential Unlocks (`src/progress.js`)**: Deterministic formula combining Accuracy Base, Time Bonus, and Precision Bonus alongside 3-star ratings, unlocking each next challenge upon completion and persisting all records in `localStorage`.

## Phase 07 — Level 2: The Rising Chamber

- **Level 2 (`LEVEL_2_CONFIG`)**: *The Rising Chamber* (`Normal`), unlocked after completing all 5 Level 1 challenges while preserving all Level 1 progress and replayability.
- **3-Node Compound Pantograph (`src/pantograph.js`)**: Multi-pivot compound linkage (`nodeCount: 3`) with fixed arm lengths, central relay hub, alternating scissor stages, and exact homothety scaling.
- **Underground Chamber Environment (`src/renderer.js`)**: Enormous rotating brass gears, mechanical pillars, brass platforms, lower control levers, dormant mainspring housing, and visual-only bottom water channels (hazards reserved for Phase 08).
- **Three Playable Level 2 Challenges (`src/blueprint.js`)**: *The Chamber Dial*, *The Floodgate Symbol*, and *The Rising Master Gear* with sequential unlocks, scoring, and 3-star completion summary.

## Phase 08 — Water and Mainspring Hazards

- **Rising Water Cycle (`src/hazards.js`)**: 10-second delta-time cycle (`SAFE` -> `WARNING` -> `RISING` -> `HIGH_WATER` -> `RECEDING`) in Level 2 that smoothly raises/lowers water, submerges and locks lower control levers during high water, and provides a safe recovery window.
- **Slipping Mainspring Coils (`src/hazards.js`)**: Three animated coils traveling along visible guide tracks with pre-surge warning animations, danger rings, `2.2s` collision cooldown, temporary tracing interruption, balanced score/accuracy penalties, spark particles, screen shake, and Web Audio cues.
- **Survival & Telemetry**: Level 2 survival countdown timer, water phase/level/countdown HUD strip, lever submersion status, coil danger warnings, and clean Level 1 isolation.

## Phase 09 — Level 3: The Coilworks Labyrinth

- **Level 3 (`LEVEL_3_CONFIG`)**: *The Coilworks Labyrinth* (`Medium-Hard`), unlocked after completing all 3 Level 2 challenges while preserving all Level 1 and Level 2 progress and replayability.
- **4-Node Compound Pantograph (`src/pantograph.js`)**: Four-stage linkage (`nodeCount: 4`) extending `PantographEngine` with fixed arm lengths, central relay hubs, dual intermediate collars, extended reach, and clear active vs. inactive/stunned joint indicators.
- **Coilworks Labyrinth Environment (`src/renderer.js`)**: Large interlocking brass gear assemblies, mechanical bridges, vertical clockwork columns, industrial pipes, reciprocating background pistons, atmospheric lighting, and warm dust motes.
- **Three Playable Level 3 Challenges (`src/blueprint.js`)**: *The Gear Bridge*, *The Mechanical Compass*, and *The Coilworks Emblem*, utilizing `HazardSystem` with faster predictable coil speeds and tuned water timing (`src/hazards.js`), full `localStorage` persistence, and Level 3 completion summary.

## Phase 10 — Level 3: Moving Clockwork Hazards

- **Four Moving Clockwork Obstacles (`src/hazards.js`, `src/config.js`)**: *Rotating Gear Barrier*, *Sliding Brass Block*, *Pendulum Hammer*, and *Rotating Clockwork Arm*, each with fixed movement boundaries, chamber structure bounds clamping, predictable delta-time cycles, and distinct arrangements across all three Level 3 challenges.
- **Geometric Collision & Gameplay Effects (`src/hazards.js`, `src/game.js`)**: Closed-form segment-to-segment, AABB, and angular gear-sector intersection tests against all movable pantograph joints and arms, enforced collision cooldowns (`2.2s`), temporary recovery stun (`0.85s`), tracing interruption, accuracy/score penalties, spark particles, and screen shake.
- **Visual & Optional Audio Warnings + HUD (`src/renderer.js`, `src/settings.js`, `index.html`)**: Flashing amber caution beacons and warning outlines before every sweep, optional Web Audio mechanical warning tones, and dedicated Level 3 obstacle warning & recovery status telemetry pills in the HUD while keeping Level 1 and Level 2 unchanged.

## Phase 11 & Phase 12 — Level 3: Precision Blueprints & Coilworks Finale

- **The Master Coilworks Blueprint (`src/blueprint.js`, `src/tracing.js`)**: Boss-style Challenge 4 for Level 3 divided into three sequential connected sections — *Section 1: Outer Gear Assembly*, *Section 2: Central Clockwork Pattern*, and *Section 3: Master Coilworks Emblem* — requiring sequential section completion while locking finished sections onto the blueprint canvas (`src/renderer.js`).
- **Escalating Section Hazards & Precision Telemetry (`src/hazards.js`, `src/progress.js`, `src/game.js`)**: Dynamic section speed scaling (`0.88x` → `1.05x` → `1.24x`) across all four moving clockwork obstacles, water cycle, and mainspring coils; endpoint accuracy, missing-section detection, excessive-deviation alerts, 5-part score breakdown, consistent `1★ / 2★ (≥90%) / 3★ (≥97% in Par Time)` ratings, Replay & Continue completion screen, and `Level 4` unlock persisted in `localStorage` upon Finale victory.

## Phase 13 — Level 4: The Flooded Orrery (5-Node Pantograph)

- **Level 4 (`LEVEL_4_CONFIG`)**: *The Flooded Orrery* (`Hard`), unlocked exclusively upon completing all 4 Level 3 challenges while preserving all Level 1–3 gameplay and saved progress.
- **5-Node Planetary Pantograph (`src/pantograph.js`)**: Four-stage five-node compound linkage (`nodeCount: 5`, `armLengthA/B = 560`) with three illuminated central relay hubs, five highlighted spine control nodes, alternating scissor stages, fixed link lengths, exact `2.50x` homothety scaling, and mouse/keyboard controls.
- **Flooded Orrery Environment (`src/renderer.js`)**: Rotating concentric astronomical gimbal rings, orbiting brass planetary nodes, celestial gears, dynamic flood basin, and illuminated five-node pivot details.
- **Three Playable Level 4 Challenges (`src/blueprint.js`, `src/menu.js`)**: *Orrery Outer Ring*, *Celestial Gear Map*, and *Flooded Orrery Symbol* integrated into Challenge Select, Level Select, precision scoring, star rating, and `localStorage` persistence.

## Phase 14 & Phase 15 — Level 4: Flooded Orrery Hazards & Advanced Precision

- **Faster Flood Cycle & Splash FX (`src/hazards.js`, `src/renderer.js`, `src/settings.js`)**: `7.2s` rising-water cycle reaching `highWaterY = 518` with splash droplets, concentric surface ripples, lower control lever & handle submersion detection (`inputSubmerged`, `leversSubmerged`), automatic restore upon receding, and Web Audio splash cues.
- **Coordinated Multi-Hazard Arrangements (`src/config.js`, `src/hazards.js`)**: Gradual difficulty scaling across Level 4 Ch. 1–3 (`0.88x` → `1.00x` → `1.12x`), pairing 2–4 independent mainspring coils with rotating gear barriers, moving brass blocks, twin opposing pendulum hammers, and rotating clockwork arms colliding accurately against all 5 pantograph nodes and linkage arms.
- **Advanced Precision & Optional Objectives (`src/blueprint.js`, `src/tracing.js`, `src/progress.js`, `src/game.js`)**: Complex circular/gear/astrolabe Level 4 designs (`85%`–`88%` targets), endpoint verification, incomplete-section accuracy gating (no unearned accuracy when sections are skipped), and persisted optional objectives (*Zero Hazard Hits*, *Accuracy ≥95%*, *Within Par Time*, and *Zero Control Node Lockouts*).

## Phase 16 — Level 4: The Flooded Orrery Finale

- **The Drowned Celestial Masterpiece (`src/blueprint.js`, `src/config.js`)**: Three-stage boss finale (`level-4-ch-4`) divided into sequential *Stage 1: Celestial Outer Ring*, *Stage 2: The Flooded Gear Network*, and *Stage 3: The Grand Orrery Emblem*.
- **Stage Difficulty Escalation & Combined Gauntlet (`src/hazards.js`, `src/renderer.js`, `src/game.js`)**: Smooth hazard & flood speed ramp across stages (`0.88x` → `1.08x` → `1.26x` obstacle cadence, `1.0x` → `1.12x` → `1.24x` water surge) integrating rapid tides, 4 mainspring coils, dual gear barriers, upper/lower brass shuttles, twin pendulum hammers, and dual clockwork arms alongside golden stage-celebration burst FX.
- **Level 4 Completion & Level 5 Unlock (`src/progress.js`, `src/menu.js`, `index.html`)**: Dedicated Finale results panel showing final accuracy, completion time, score, 1–3 stars, completed stages (`3/3`), Replay, and Continue controls, persisting completion and unlocking `Level 5` strictly after the Level 4 Finale.

## Phase 17 — Level 5: The Grand Horology (6-Node Pantograph)

- **Level 5 (`LEVEL_5_CONFIG`)**: *The Grand Horology* (`Master`), unlocked strictly upon completing Level 4 Finale (`level-4-ch-4`) while preserving all Levels 1–4 progress.
- **6-Node Master Pantograph (`src/pantograph.js`)**: Five-stage alternating Scheiner compound linkage (`nodeCount: 6`, `armLengthA/B = 600` at `2.50x` scale) with four illuminated central relay hubs, five spine control pivots, fixed arm lengths, collinearity invariants, and mouse/keyboard controls.
- **Grand Horology Cathedral Theme (`src/renderer.js`)**: Monumental counter-rotating antique bronze/brass/gold cathedral gears, oscillating balance wheel, sweeping chronometer hands, and engraved sixty-tick chapter bezel.
- **Three Playable Level 5 Challenges (`src/blueprint.js`, `src/menu.js`)**: *Master Gear Foundation*, *The Mechanical Universe*, and *Grand Horology Seal* integrated with precision tracing, scoring, star ratings, pause/retry, Level Select, and `localStorage` persistence.

## Phase 18 — Level 5: Extreme Survival

- **Extreme Variable Tide System (`src/hazards.js`, `src/config.js`, `src/renderer.js`)**: Faster, multi-surge deterministic flood cycles (`level5WaterWaves`) with pre-rise `SURGE PEAK` watermark warnings, warning lamp beacons, Web Audio surge chimes, dynamic submergence & lockout of lower control levers and low pantograph control nodes (`submergedNodeIds`), dual wave crests, and rising bubble FX.
- **Master Mainspring Patterns & Combined Obstacles (`src/hazards.js`, `src/renderer.js`)**: Up to five fast slipping mainspring coils with distinct `linear`, `arc`, `orbital`, `figure_eight`, and `zigzag` tracks coordinated with rotating gear barriers, sliding brass blocks, dual pendulum hammers, rotating clockwork arms, and new `moving_platform` shutter lifts colliding against all 6 nodes and linkage arms.
- **Dynamic Escalation & Survival Scoring (`src/hazards.js`, `src/progress.js`, `src/game.js`)**: Smooth hazard acceleration across Survival Tiers I–IV, Level 5 survival countdown timer & HUD telemetry (`#hazard-survival-pill`), impact shockwave rings, survival-time bonus (`Survival Bonus`) alongside precision scoring and 1★/2★ (≥90%)/3★ (≥97% in Par Time) ratings, while keeping Levels 1–4 untouched.

## Phase 19 — The Grand Horology – Master of Time (Final Challenge)

- **Ultimate 3-Stage Final Challenge (`src/blueprint.js`, `src/config.js`, `src/hazards.js`)**: Unlocked sequentially after Level 5 Challenge 3 (`level-5-ch-4`), uniting the 6-node pantograph across *Stage 1: The Eternal Gear* (`≥85%`, moderate clockwork hazards), *Stage 2: The Drowning Clock* (`≥90%`, rapidly rising water, multi-pattern coils, rotating barriers, dual hammers), and *Stage 3: The Master of Time* (complex master emblem under gradually accelerating combined hazards).
- **Grand Finale Victory Cinematic & Final Progression (`src/renderer.js`, `src/settings.js`, `src/game.js`, `src/progress.js`, `src/menu.js`)**: Introduces the 6-node clockwork chamber with *Start Final Challenge*, stops all hazards upon victory, accelerates synchronized cathedral gear & clock-hand animation with imperial golden sunburst FX, plays `playMasterOfTimeFanfare()`, displays the **MASTER OF TIME** screen with full stats (accuracy, time, score, stars, collisions, completed stages, best score), and persists campaign completion & all unlocked rewards in `localStorage`.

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
│   ├── menu.js
│   ├── pantograph.js
│   ├── progress.js
│   ├── renderer.js
│   ├── settings.js
│   ├── state.js
│   ├── blueprint.js
│   ├── hazards.js
│   └── tracing.js
└── styles/
    └── main.css
```

## Running Locally

Serve the directory over a local HTTP server (required for native ES Modules):

```bash
# Python 3
python -m http.server 8080

# Or Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.
