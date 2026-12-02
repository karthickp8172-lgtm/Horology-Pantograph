import { getBlueprintsForLevel } from './blueprint.js';
import {
    GAME_CONFIG,
    HAZARD_CONFIG,
    INPUT_KEYS,
    LEVELS_REGISTRY,
    PANTOGRAPH_CONFIG,
} from './config.js';
import {
    CoilState,
    HazardSystem,
    ObstacleState,
    ObstacleType,
    WaterPhase,
} from './hazards.js';
import { InputManager } from './input.js';
import { MenuController, MenuScreen } from './menu.js';
import { PantographEngine } from './pantograph.js';
import {
    calculateChallengeScore,
    calculateGearStars,
    evaluatePerformanceObjectives,
    ProgressManager,
} from './progress.js';
import { Renderer } from './renderer.js';
import { SettingsManager, SoundFeedback } from './settings.js';
import { GameState, StateManager } from './state.js';
import { TracingEngine } from './tracing.js';

/**
 * Coordinates the main animation loop, state transitions, menu navigation,
 * pantograph physics updates, persisted settings, input actions, and HUD updates.
 */
export class Game {
    /**
     * @param {{
     *   canvas: HTMLCanvasElement,
     *   stageElement?: HTMLElement | null,
     *   menuLayer?: HTMLElement | null,
     *   hudElements: {
     *     hudBar?: HTMLElement | null,
     *     levelName: HTMLElement | null,
     *     timer: HTMLElement | null,
     *     score: HTMLElement | null,
     *     scaleValue?: HTMLElement | null,
     *     scaleDownBtn?: HTMLButtonElement | null,
     *     scaleUpBtn?: HTMLButtonElement | null,
     *     progressLabel: HTMLElement | null,
     *     progressFill: HTMLElement | null,
     *     progressBar: HTMLElement | null,
     *     muteBtn: HTMLButtonElement | null,
     *     muteLabel: HTMLElement | null,
     *     restartBtn: HTMLButtonElement | null,
     *     pauseBtn: HTMLButtonElement | null,
     *     overlay: HTMLElement | null,
     *     overlayEyebrow: HTMLElement | null,
     *     overlayTitle: HTMLElement | null,
     *     overlaySubtitle: HTMLElement | null,
     *     primaryActionBtn: HTMLButtonElement | null,
     *     secondaryActionBtn: HTMLButtonElement | null,
     *     stateBadge: HTMLElement | null,
     *     pantographReadout?: HTMLElement | null,
     *     pointerReadout: HTMLElement | null,
     *   }
     * }} dependencies
     */
    constructor({ canvas, stageElement = null, menuLayer = null, hudElements }) {
        this.canvas = canvas;
        this.stageElement = stageElement;
        this.hud = hudElements;

        this.state = new StateManager(GameState.LOADING);
        this.input = new InputManager(canvas);
        this.renderer = new Renderer(canvas);
        this.settings = new SettingsManager(stageElement);
        this.soundFeedback = new SoundFeedback();
        this.progress = new ProgressManager();
        this.pantograph = new PantographEngine();
        this.tracing = new TracingEngine({ blueprintIndex: 0, levelNumber: 1 });
        this.hazards = new HazardSystem();
        this.currentLevelNumber = 1;
        this.currentChallengeIndex = 0;
        this.survivalTimeLimit = null;
        this.lastAwardedStars = 0;
        this.lastScoreBreakdown = null;
        this.lastObjectives = null;
        this.lostControlNodeAccess = false;
        this.lastPreviousBest = null;
        this.lastUnlockedNextIndex = null;
        this.lastUnlockedLevel2 = false;
        this.lastUnlockedNextLevelNumber = null;
        this.lastLevelAllCompleted = false;
        this.isGrandFinaleVictory = false;
        this.sectionNotice = null;

        this._isRunning = false;
        this._rafId = null;
        this._lastTimestamp = null;

        this.session = {
            levelName: this.tracing.blueprint.name,
            elapsedSeconds: 0,
            score: GAME_CONFIG.initialScore,
            progressPercent: GAME_CONFIG.initialProgress,
            muted: false,
            failureReasonOverride: null,
        };

        this.clockTime = 0;
        this.ambientTime = 0;
        this.cameraOffset = { x: 0, y: 0 };

        this._resizeObserver = null;
        this._uiAbortController = null;
        this._unsubscribeState = null;

        this._onFrame = this._frame.bind(this);
        this._onResize = this._handleResize.bind(this);
        this._onVisibilityChange = this._handleVisibilityChange.bind(this);

        this.menu = new MenuController({
            menuLayer,
            settings: this.settings,
            progress: this.progress,
            onPlay: (levelNumber = 1, challengeIndex = 0) =>
                this.enterLevelIntro(levelNumber, challengeIndex),
            onInteractionSound: () => this._playUiTick(),
        });

        this._bindUI();
        this._unsubscribeState = this.state.onChange(() => this._syncOverlayAndHud());
    }

    /**
     * Starts the game loop safely, preventing duplicate animation loops.
     */
    start() {
        if (this._isRunning) {
            return;
        }

        this.input.attach();
        window.addEventListener('resize', this._onResize);
        document.addEventListener('visibilitychange', this._onVisibilityChange);

        if (typeof ResizeObserver !== 'undefined' && this.stageElement) {
            this._resizeObserver = new ResizeObserver(() => this._handleResize());
            this._resizeObserver.observe(this.stageElement);
        }

        this._handleResize();
        this._syncOverlayAndHud();

        this._isRunning = true;
        this._lastTimestamp = null;
        this._scheduleNextFrame();
    }

    /**
     * Stops the animation loop and cleans up all event listeners and subsystems.
     */
    destroy() {
        this._isRunning = false;
        this._cancelPendingFrame();
        this.input.detach();
        this.menu.destroy();
        this.settings.destroy();
        this.soundFeedback.destroy();
        this.hazards.haltAllHazards();
        this.renderer.destroy();

        if (this._uiAbortController) {
            this._uiAbortController.abort();
            this._uiAbortController = null;
        }
        if (this._unsubscribeState) {
            this._unsubscribeState();
            this._unsubscribeState = null;
        }

        window.removeEventListener('resize', this._onResize);
        document.removeEventListener('visibilitychange', this._onVisibilityChange);

        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
            this._resizeObserver = null;
        }
    }

    /**
     * Resets session counters and enters active PLAYING state.
     */
    /**
     * Prepares the selected level & challenge and displays its introduction screen.
     * @param {number} [levelNumber=this.currentLevelNumber]
     * @param {number} [challengeIndex=this.currentChallengeIndex]
     */
    enterLevelIntro(
        levelNumber = this.currentLevelNumber,
        challengeIndex = this.currentChallengeIndex
    ) {
        const safeLevel = this.progress.isLevelUnlocked(levelNumber) ? levelNumber : 1;
        const list = getBlueprintsForLevel(safeLevel);
        const bp = list[challengeIndex] ?? list[0];
        const rec = this.progress.getChallengeProgress(bp.id);

        this.currentLevelNumber = safeLevel;
        this.currentChallengeIndex = rec.unlocked ? challengeIndex : 0;

        this._resetLevelAttemptState();
        this.state.setState(GameState.LEVEL_INTRO);
        this._syncOverlayAndHud();
    }

    /**
     * Resets session counters for the active challenge and enters PLAYING.
     * Does not erase saved best results in ProgressManager.
     */
    startOrRestartPlay() {
        this._resetLevelAttemptState();
        this.state.setState(GameState.PLAYING);
        this._syncOverlayAndHud();
    }

    _resetLevelAttemptState() {
        const levelCfg = LEVELS_REGISTRY[this.currentLevelNumber] ?? LEVELS_REGISTRY[1];
        const hasHazards = this.currentLevelNumber >= 2 && this.currentLevelNumber <= 5;

        this.pantograph.setNodeCount(levelCfg.nodeCount);
        this.tracing.loadBlueprint(this.currentChallengeIndex, this.currentLevelNumber);
        this.hazards.reset(hasHazards, this.currentLevelNumber, this.currentChallengeIndex);
        this.survivalTimeLimit = levelCfg.survivalTimeSeconds?.[this.currentChallengeIndex] ?? null;

        this.session.elapsedSeconds = 0;
        this.session.score = GAME_CONFIG.initialScore;
        this.session.progressPercent = GAME_CONFIG.initialProgress;
        this.session.levelName = this.tracing.blueprint.name;
        this.session.failureReasonOverride = null;
        this.lastAwardedStars = 0;
        this.lastScoreBreakdown = null;
        this.lastObjectives = null;
        this.lostControlNodeAccess = false;
        this.lastPreviousBest = null;
        this.lastUnlockedNextIndex = null;
        this.lastUnlockedLevel2 = false;
        this.lastUnlockedNextLevelNumber = null;
        this.lastLevelAllCompleted = false;
        this.isGrandFinaleVictory = false;
        this.sectionNotice = null;
        this.cameraOffset.x = 0;
        this.cameraOffset.y = 0;
    }

    togglePause() {
        if (this.state.is(GameState.PLAYING)) {
            this.pantograph.isDragging = false;
            this.pantograph.isHovered = false;
            this.tracing.setDrawingActive(false);
            this.canvas.style.cursor = 'default';
            this.state.setState(GameState.PAUSED);
        } else if (this.state.is(GameState.PAUSED)) {
            this.state.setState(GameState.PLAYING);
        }
    }

    toggleDrawing() {
        if (!this.state.is(GameState.PLAYING)) {
            return;
        }
        if (this.hazards.enabled && this.hazards.water.inputSubmerged) {
            this.lostControlNodeAccess = true;
            this.soundFeedback.playWaterSplash({
                muted: this.session.muted,
                sfxVolume: this.settings.get().sfxVolume,
            });
            return;
        }
        if (this.hazards.enabled && this.hazards.recoveryStunRemaining > 0) {
            return;
        }
        this._playUiTick();
        this.tracing.toggleDrawing(this.pantograph.output);
        this._syncTracingUI();

        const outcome = this.tracing.checkProgressOutcome();
        if (outcome === 'SECTION_COMPLETE') {
            this._advanceFinaleSection();
        } else if (outcome === 'PASS') {
            this._completeBlueprint();
        }
        // Keep the player in PLAYING on 'FAIL_LOW_ACCURACY' when pausing drawing with Space,
        // so they can see the accuracy guidance and press C (Clear Trace) or Enter (Check Trace).
    }

    clearTrace() {
        if (!this.state.is(GameState.PLAYING)) {
            return;
        }
        this._playUiTick();
        this.tracing.resetAttempt({ countAsCorrection: true, resetAllSections: false });
        this.session.progressPercent = this.tracing.progressPercent;
        this.session.score = 0;
        this._syncTracingUI();
        this._syncOverlayAndHud();
    }

    submitTrace() {
        if (!this.state.is(GameState.PLAYING)) {
            return;
        }
        this._playUiTick();
        this.tracing.setDrawingActive(false);
        const evaluation = this.tracing.evaluateAttempt();
        if (evaluation.passed) {
            if (this.tracing.hasMoreSections()) {
                this._advanceFinaleSection();
            } else {
                this._completeBlueprint();
            }
        } else {
            this._failBlueprint();
        }
    }

    _advanceFinaleSection() {
        const nextMeta = this.tracing.advanceToNextSection();
        if (!nextMeta) {
            this._completeBlueprint();
            return;
        }
        this.hazards.setFinaleStage(this.tracing.activeSectionIndex);
        this.hazards.setHazardTimeScale(
            nextMeta.hazardSpeedScale ?? 1.0,
            nextMeta.waterSpeedScale ?? 1.0
        );
        this.hazards.spawnCelebrationBurst(
            this.tracing.blueprint.targetCenter.x,
            this.tracing.blueprint.targetCenter.y,
            24
        );
        this.soundFeedback.playSectionComplete({
            muted: this.session.muted,
            sfxVolume: this.settings.get().sfxVolume,
        });
        this.sectionNotice = {
            title: `${nextMeta.title.toUpperCase()} ENGAGED`,
            remaining: 2.8,
            duration: 2.8,
        };
        this.session.progressPercent = this.tracing.progressPercent;
        this._syncTracingUI();
        this._syncOverlayAndHud();
    }

    _completeBlueprint() {
        this.tracing.setDrawingActive(false);
        this.pantograph.isDragging = false;
        this.sectionNotice = null;
        this.session.progressPercent = this.tracing.progressPercent;

        const bp = this.tracing.blueprint;
        const survivalBonus =
            this.currentLevelNumber === 5 && this.survivalTimeLimit !== null
                ? Math.round(
                      Math.max(0, (this.survivalTimeLimit - this.session.elapsedSeconds) * 2.0) +
                          Math.min(180, this.session.elapsedSeconds * 1.5)
                  )
                : 0;
        const rawBreakdown = calculateChallengeScore({
            accuracyPercent: this.tracing.accuracyPercent,
            requiredAccuracy: bp.requiredAccuracy,
            elapsedSeconds: this.session.elapsedSeconds,
            parTimeSeconds: bp.parTimeSeconds,
            offTrackPoints: this.tracing.offTrackPoints,
            endpointAccuracyPercent: this.tracing.endpointAccuracyPercent,
            correctionCount: this.tracing.correctionCount,
            maxCorrections: bp.maxCorrections,
            survivalBonus,
            completed: true,
        });
        const totalScore = Math.max(0, rawBreakdown.totalScore - this.hazards.scorePenalty);
        const breakdown = { ...rawBreakdown, totalScore };
        this.lastScoreBreakdown = breakdown;
        this.session.score = totalScore;

        this.lastAwardedStars = calculateGearStars(
            this.tracing.accuracyPercent,
            bp.requiredAccuracy,
            this.session.elapsedSeconds,
            bp.parTimeSeconds
        );

        const objectives = evaluatePerformanceObjectives({
            accuracyPercent: this.tracing.accuracyPercent,
            requiredAccuracy: bp.requiredAccuracy,
            correctionCount: this.tracing.correctionCount,
            maxCorrections: bp.maxCorrections,
            elapsedSeconds: this.session.elapsedSeconds,
            parTimeSeconds: bp.parTimeSeconds,
            hazardHits: this.hazards.hazardHits,
            lostControlNodeAccess: this.lostControlNodeAccess,
        });
        this.lastObjectives = objectives;

        const savedResult = this.progress.recordChallengeCompletion({
            levelNumber: this.currentLevelNumber,
            challengeIndex: this.currentChallengeIndex,
            accuracyPercent: this.tracing.accuracyPercent,
            score: breakdown.totalScore,
            stars: this.lastAwardedStars,
            elapsedSeconds: this.session.elapsedSeconds,
            correctionCount: this.tracing.correctionCount,
            endpointAccuracyPercent: this.tracing.endpointAccuracyPercent,
            objectives,
        });
        this.lastPreviousBest = savedResult.previousBest ?? null;
        this.lastUnlockedNextIndex = savedResult.unlockedNextIndex;
        this.lastUnlockedLevel2 = savedResult.unlockedLevel2;
        this.lastUnlockedNextLevelNumber = savedResult.unlockedNextLevelNumber ?? null;
        this.lastLevelAllCompleted = savedResult.levelAllCompleted;

        const isGrandHorologyFinale = this.currentLevelNumber === 5 && bp.isFinale;
        this.isGrandFinaleVictory = isGrandHorologyFinale;

        if (isGrandHorologyFinale) {
            this.hazards.haltAllHazards();
            this.cameraOffset.x = 0;
            this.cameraOffset.y = 0;
            this.hazards.spawnCelebrationBurst(bp.targetCenter.x, bp.targetCenter.y, 44);
            this.hazards.spawnCelebrationBurst(this.pantograph.input.x, this.pantograph.input.y, 20);
            this.soundFeedback.playMasterOfTimeFanfare({
                muted: this.session.muted,
                sfxVolume: this.settings.get().sfxVolume,
            });
        } else if (bp.isFinale) {
            this.hazards.spawnCelebrationBurst(bp.targetCenter.x, bp.targetCenter.y, 34);
            this.soundFeedback.playFinaleVictory({
                muted: this.session.muted,
                sfxVolume: this.settings.get().sfxVolume,
            });
        }

        this.state.setState(GameState.LEVEL_COMPLETE);
    }

    _failBlueprint() {
        this.tracing.setDrawingActive(false);
        this.pantograph.isDragging = false;
        this.session.progressPercent = this.tracing.progressPercent;
        this.state.setState(GameState.GAME_OVER);
    }

    /**
     * Adjusts pantograph scale ratio and refreshes HUD readouts.
     * @param {number} direction -1 or +1
     */
    adjustScale(direction) {
        if (!this.state.is(GameState.PLAYING)) {
            return;
        }
        if (this.hazards.enabled && this.hazards.water.leversSubmerged) {
            this.hazards.blockedLeverFlash = 0.65;
            this.soundFeedback.playWaterWarning({
                muted: this.session.muted,
                sfxVolume: this.settings.get().sfxVolume,
            });
            return;
        }
        const prev = this.pantograph.scale;
        const next = this.pantograph.stepScale(direction);
        if (next !== prev) {
            this._playUiTick();
            this._syncScaleUI();
        }
    }

    toggleMute() {
        this.session.muted = !this.session.muted;
        this._syncMuteUI();
    }

    _playUiTick() {
        this.soundFeedback.playClick({
            muted: this.session.muted,
            sfxVolume: this.settings.get().sfxVolume,
        });
    }

    /**
     * Schedules a single animation frame while guarding against duplicates.
     */
    _scheduleNextFrame() {
        if (!this._isRunning || this._rafId !== null || document.hidden) {
            return;
        }
        this._rafId = window.requestAnimationFrame(this._onFrame);
    }

    _cancelPendingFrame() {
        if (this._rafId !== null) {
            window.cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }

    /**
     * Main requestAnimationFrame callback.
     * @param {number} timestamp
     */
    _frame(timestamp) {
        this._rafId = null;
        if (!this._isRunning || document.hidden) {
            return;
        }

        if (this._lastTimestamp === null) {
            this._lastTimestamp = timestamp;
        }

        const rawDelta = (timestamp - this._lastTimestamp) / 1000;
        this._lastTimestamp = timestamp;

        const dt = Math.min(Math.max(rawDelta, 0), GAME_CONFIG.maxDeltaSeconds);

        this.update(dt);
        this.render();
        this.input.endFrame();

        this._scheduleNextFrame();
    }

    /**
     * Frame-independent state, timer, and input update step.
     * @param {number} dt Delta time in seconds.
     */
    update(dt) {
        this.state.update(dt);
        this.ambientTime += dt;

        // Global shortcut handling
        if (!this.state.is(GameState.LOADING) && this.input.wasKeyPressed(INPUT_KEYS.MUTE)) {
            this.toggleMute();
        }

        if (this.input.wasKeyPressed(INPUT_KEYS.PAUSE)) {
            if (this.state.is(GameState.MENU)) {
                this.menu.handleEscape();
            } else if (this.state.is(GameState.LEVEL_INTRO)) {
                this._playUiTick();
                this.state.setState(GameState.MENU);
            } else if (this.state.isAny(GameState.PLAYING, GameState.PAUSED)) {
                this.togglePause();
            }
        }

        if (
            this.input.wasKeyPressed(INPUT_KEYS.RESTART) &&
            this.state.isAny(
                GameState.LEVEL_INTRO,
                GameState.PLAYING,
                GameState.PAUSED,
                GameState.LEVEL_COMPLETE,
                GameState.GAME_OVER
            )
        ) {
            this.startOrRestartPlay();
            return;
        }

        // State-specific updates
        if (this.state.is(GameState.LOADING)) {
            this.clockTime += dt * 0.25;
            if (this.state.elapsedInState >= GAME_CONFIG.loadingDurationSeconds) {
                this.state.setState(GameState.MENU);
            }
        } else if (this.state.is(GameState.MENU)) {
            this.clockTime += dt * 0.35;
            const activeEl = document.activeElement;
            const isButtonFocused = activeEl instanceof HTMLButtonElement;
            if (
                this.menu.activeScreen === MenuScreen.MAIN &&
                !isButtonFocused &&
                (this.input.wasKeyPressed('Enter') || this.input.wasKeyPressed('Space'))
            ) {
                this._playUiTick();
                this.menu.setScreen(MenuScreen.CHALLENGES);
            }
        } else if (this.state.is(GameState.LEVEL_INTRO)) {
            this.clockTime += dt * 0.25;
            const activeEl = document.activeElement;
            const isButtonFocused = activeEl instanceof HTMLButtonElement;
            if (
                !isButtonFocused &&
                (this.input.wasKeyPressed('Enter') || this.input.wasKeyPressed('Space'))
            ) {
                this._playUiTick();
                this.startOrRestartPlay();
            }
        } else if (this.state.is(GameState.PLAYING)) {
            this.clockTime += dt;
            this.session.elapsedSeconds += dt;
            if (this.sectionNotice) {
                this.sectionNotice.remaining -= dt;
                if (this.sectionNotice.remaining <= 0) {
                    this.sectionNotice = null;
                }
            }

            if (this.hazards.enabled) {
                const hazardEvents = this.hazards.update(
                    dt,
                    this.pantograph.getRenderState()
                );
                if (this.hazards.water.leversSubmerged || this.hazards.water.inputSubmerged) {
                    this.lostControlNodeAccess = true;
                }
                if (this.hazards.water.inputSubmerged) {
                    this.tracing.setDrawingActive(false);
                }
                this.pantograph.isStunned =
                    this.hazards.recoveryStunRemaining > 0 || this.hazards.water.inputSubmerged;

                if (hazardEvents.waterMajorWarn) {
                    this.soundFeedback.playWaterSurgeAlert({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                } else if (hazardEvents.waterWarned) {
                    this.soundFeedback.playWaterWarning({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                }
                if (hazardEvents.tierEscalated) {
                    const romanTiers = ['I', 'II', 'III', 'IV'];
                    const roman = romanTiers[this.hazards.survivalTier - 1] ?? String(this.hazards.survivalTier);
                    this.sectionNotice = {
                        title: `SURVIVAL TIER ${roman} — HAZARDS ACCELERATING`,
                        remaining: 2.2,
                        duration: 2.2,
                    };
                    this.soundFeedback.playDifficultyEscalation({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                }
                if (hazardEvents.waterSplashed) {
                    this.soundFeedback.playWaterSplash({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                }
                if (hazardEvents.coilWarned) {
                    this.soundFeedback.playCoilWarning({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                }
                if (hazardEvents.obstacleWarned) {
                    this.soundFeedback.playObstacleWarning({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                }
                if (hazardEvents.collision?.hit) {
                    this.tracing.setDrawingActive(false);
                    this.tracing.applyAccuracyPenalty(HAZARD_CONFIG.accuracyPenaltyPerHit);
                    this.session.score = Math.max(
                        0,
                        this.session.score - HAZARD_CONFIG.scorePenaltyPerHit
                    );
                    this.soundFeedback.playCollision({
                        muted: this.session.muted,
                        sfxVolume: this.settings.get().sfxVolume,
                    });
                    this._syncTracingUI();

                    if (this.hazards.hazardHits >= this.hazards.maxHazardHits) {
                        const hitSource = hazardEvents.collision.sourceLabel ?? 'hazard';
                        this.session.failureReasonOverride =
                            `Pantograph linkage damaged by ${hitSource} after ${this.hazards.hazardHits} impacts.`;
                        this._failBlueprint();
                        return;
                    }
                }

                if (
                    this.survivalTimeLimit !== null &&
                    this.survivalTimeLimit - this.session.elapsedSeconds <= 0
                ) {
                    this.session.failureReasonOverride =
                        'Chamber survival time expired before completing the blueprint.';
                    this._failBlueprint();
                    return;
                }

                this._syncHazardUI();
                this._syncScaleUI();
            }

            this._updatePantographControls(dt);
            this._updateCameraInspection(dt);
        } else if (this.state.is(GameState.LEVEL_COMPLETE)) {
            if (this.isGrandFinaleVictory) {
                this.clockTime += dt * 2.1;
                this.hazards._updateSparks(dt);
            } else {
                this.clockTime += dt * 0.2;
            }
        }

        this._updateLiveTelemetry();
    }

    /**
     * Renders the pocketwatch interior scene and pantograph linkage via Renderer.
     */
    render() {
        const levelCfg = LEVELS_REGISTRY[this.currentLevelNumber] ?? LEVELS_REGISTRY[1];
        const activeTheme = this.state.isAny(GameState.MENU, GameState.LOADING)
            ? 'pocketwatch'
            : levelCfg.theme;

        this.renderer.render({
            clockTime: this.clockTime,
            ambientTime: this.ambientTime,
            state: this.state.current,
            theme: activeTheme,
            cameraOffset: this.cameraOffset,
            pointer: this.input.mouse,
            pantograph: this.pantograph.getRenderState(),
            tracing: this.tracing.getRenderState(),
            hazards: this.hazards.getRenderState(),
            sectionNotice: this.sectionNotice,
            isGrandFinaleVictory:
                this.isGrandFinaleVictory && this.state.is(GameState.LEVEL_COMPLETE),
        });
    }

    /**
     * Connects mouse dragging, keyboard movement, scale, and tracing controls.
     * @param {number} dt
     */
    _updatePantographControls(dt) {
        if (
            this.input.wasKeyPressed(INPUT_KEYS.SCALE_DOWN) ||
            this.input.wasKeyPressed(INPUT_KEYS.SCALE_DOWN_ALT)
        ) {
            this.adjustScale(-1);
        }
        if (
            this.input.wasKeyPressed(INPUT_KEYS.SCALE_UP) ||
            this.input.wasKeyPressed(INPUT_KEYS.SCALE_UP_ALT)
        ) {
            this.adjustScale(1);
        }

        const isButtonFocused = document.activeElement instanceof HTMLButtonElement;
        if (!isButtonFocused && this.input.wasKeyPressed(INPUT_KEYS.TOGGLE_DRAW)) {
            this.toggleDrawing();
        }
        if (this.input.wasKeyPressed(INPUT_KEYS.CLEAR_TRACE)) {
            this.clearTrace();
        }
        if (!isButtonFocused && this.input.wasKeyPressed(INPUT_KEYS.SUBMIT_TRACE)) {
            this.submitTrace();
            return;
        }

        const mouse = this.input.mouse;
        const nearHandle = mouse.isInside && this.pantograph.isPointNearControl(mouse.x, mouse.y);
        this.pantograph.isHovered = nearHandle;

        if (mouse.justPressed) {
            if (nearHandle) {
                this.pantograph.isDragging = true;
                this._playUiTick();
            } else if (this.hazards.enabled) {
                const leverCheck = this.hazards.hitTestLever(mouse.x, mouse.y);
                if (leverCheck.lever) {
                    if (leverCheck.blocked) {
                        this.soundFeedback.playWaterWarning({
                            muted: this.session.muted,
                            sfxVolume: this.settings.get().sfxVolume,
                        });
                    } else {
                        this._activateChamberLever(leverCheck.lever.action);
                    }
                }
            }
        }

        if (this.pantograph.isDragging) {
            if (mouse.isDown) {
                this.pantograph.setTargetPosition(mouse.x, mouse.y);
            }
            if (!mouse.isDown || mouse.justReleased) {
                this.pantograph.isDragging = false;
            }
        } else {
            const dir = this.input.getDirectionVector();
            if (dir.x !== 0 || dir.y !== 0) {
                this.pantograph.nudgeTarget(dir, dt);
            }
        }

        this.pantograph.update(dt);

        const canRecordTrace =
            !this.hazards.enabled || this.hazards.recoveryStunRemaining <= 0;
        if (canRecordTrace && this.tracing.recordOutputPoint(this.pantograph.output)) {
            this.session.progressPercent = this.tracing.progressPercent;
            const previewScore = calculateChallengeScore({
                accuracyPercent: this.tracing.accuracyPercent,
                requiredAccuracy: this.tracing.blueprint.requiredAccuracy,
                elapsedSeconds: this.session.elapsedSeconds,
                parTimeSeconds: this.tracing.blueprint.parTimeSeconds,
                offTrackPoints: this.tracing.offTrackPoints,
            });
            this.session.score = Math.max(
                0,
                Math.round(previewScore.accuracyScore * (this.tracing.progressPercent / 100)) -
                    this.hazards.scorePenalty
            );
            this._syncTracingUI();

            const outcome = this.tracing.checkProgressOutcome();
            if (outcome === 'SECTION_COMPLETE') {
                this._advanceFinaleSection();
                return;
            }
            if (outcome === 'PASS') {
                this._completeBlueprint();
                return;
            }
        }

        if (this.pantograph.isDragging) {
            this.canvas.style.cursor = 'grabbing';
        } else if (this.pantograph.isHovered) {
            this.canvas.style.cursor = 'grab';
        } else {
            this.canvas.style.cursor = 'crosshair';
        }
    }

    /**
     * Subtle background parallax follow based on pantograph displacement.
     * @param {number} dt
     */
    _updateCameraInspection(dt) {
        const dx = this.pantograph.input.x - PANTOGRAPH_CONFIG.initialInput.x;
        const dy = this.pantograph.input.y - PANTOGRAPH_CONFIG.initialInput.y;
        const targetX = Math.max(-10, Math.min(10, -dx * 0.03));
        const targetY = Math.max(-10, Math.min(10, -dy * 0.03));
        const smoothing = 1 - Math.exp(-8 * dt);

        this.cameraOffset.x += (targetX - this.cameraOffset.x) * smoothing;
        this.cameraOffset.y += (targetY - this.cameraOffset.y) * smoothing;
    }

    _handleResize() {
        this.renderer.resize();
        if (this._isRunning) {
            this.render();
        }
    }

    _handleVisibilityChange() {
        if (document.hidden) {
            this._cancelPendingFrame();
            this._lastTimestamp = null;
            if (this.state.is(GameState.PLAYING)) {
                this.state.setState(GameState.PAUSED);
            }
        } else if (this._isRunning) {
            this._lastTimestamp = null;
            this._scheduleNextFrame();
        }
    }

    _bindUI() {
        this._uiAbortController = new AbortController();
        const { signal } = this._uiAbortController;

        this.hud.muteBtn?.addEventListener(
            'click',
            (event) => {
                this.toggleMute();
                this._playUiTick();
                if (event.detail > 0) this.hud.muteBtn?.blur();
            },
            { signal }
        );
        this.hud.restartBtn?.addEventListener(
            'click',
            (event) => {
                if (!this.state.is(GameState.LOADING)) {
                    this._playUiTick();
                    this.startOrRestartPlay();
                }
                if (event.detail > 0) this.hud.restartBtn?.blur();
            },
            { signal }
        );
        this.hud.pauseBtn?.addEventListener(
            'click',
            (event) => {
                this._playUiTick();
                this.togglePause();
                if (event.detail > 0) this.hud.pauseBtn?.blur();
            },
            { signal }
        );

        this.hud.primaryActionBtn?.addEventListener(
            'click',
            (event) => {
                this._playUiTick();
                if (this.state.is(GameState.PAUSED)) {
                    this.state.setState(GameState.PLAYING);
                } else if (this.state.is(GameState.LEVEL_COMPLETE)) {
                    const list = getBlueprintsForLevel(this.currentLevelNumber);
                    const nextIdx = this.currentChallengeIndex + 1;
                    const nextLevel = this.currentLevelNumber + 1;
                    if (nextIdx < list.length) {
                        this.enterLevelIntro(this.currentLevelNumber, nextIdx);
                    } else if (LEVELS_REGISTRY[nextLevel] && this.progress.isLevelUnlocked(nextLevel)) {
                        this.enterLevelIntro(nextLevel, 0);
                    } else {
                        this.state.setState(GameState.MENU);
                        this.menu.setScreen(MenuScreen.CHALLENGES, this.currentLevelNumber);
                    }
                } else {
                    this.startOrRestartPlay();
                }
                if (event.detail > 0) this.hud.primaryActionBtn?.blur();
            },
            { signal }
        );

        this.hud.replayActionBtn?.addEventListener(
            'click',
            () => {
                this._playUiTick();
                this.startOrRestartPlay();
            },
            { signal }
        );

        this.hud.challengesActionBtn?.addEventListener(
            'click',
            () => {
                this._playUiTick();
                this.state.setState(GameState.MENU);
                this.menu.setScreen(MenuScreen.CHALLENGES, this.currentLevelNumber);
            },
            { signal }
        );

        this.hud.secondaryActionBtn?.addEventListener(
            'click',
            () => {
                this._playUiTick();
                this.state.setState(GameState.MENU);
            },
            { signal }
        );

        this.hud.scaleDownBtn?.addEventListener(
            'click',
            (event) => {
                this.adjustScale(-1);
                if (event.detail > 0) this.hud.scaleDownBtn?.blur();
            },
            { signal }
        );
        this.hud.scaleUpBtn?.addEventListener(
            'click',
            (event) => {
                this.adjustScale(1);
                if (event.detail > 0) this.hud.scaleUpBtn?.blur();
            },
            { signal }
        );

        this.hud.drawToggleBtn?.addEventListener(
            'click',
            () => {
                this.toggleDrawing();
                this.hud.drawToggleBtn?.blur();
            },
            { signal }
        );
        this.hud.clearTraceBtn?.addEventListener(
            'click',
            () => {
                this.clearTrace();
                this.hud.clearTraceBtn?.blur();
            },
            { signal }
        );
        this.hud.checkTraceBtn?.addEventListener(
            'click',
            () => {
                this.submitTrace();
                this.hud.checkTraceBtn?.blur();
            },
            { signal }
        );
    }

    _syncTracingUI() {
        const {
            accuracyValue,
            accuracyGroup,
            progressLabel,
            progressFill,
            progressBar,
            score,
            drawToggleBtn,
            drawStatusLabel,
            objectiveText,
        } = this.hud;

        const acc = this.tracing.accuracyPercent;
        const prog = this.tracing.progressPercent;

        if (accuracyValue) {
            accuracyValue.textContent = `${acc}%`;
        }
        if (accuracyGroup) {
            if (this.tracing.totalUserPoints === 0) {
                accuracyGroup.removeAttribute('data-quality');
            } else if (acc >= this.tracing.blueprint.requiredAccuracy) {
                accuracyGroup.setAttribute('data-quality', 'good');
            } else if (acc >= 50) {
                accuracyGroup.setAttribute('data-quality', 'warn');
            } else {
                accuracyGroup.setAttribute('data-quality', 'poor');
            }
        }
        if (progressLabel) {
            progressLabel.textContent = `${prog}%`;
        }
        if (progressFill) {
            progressFill.style.width = `${prog}%`;
        }
        if (progressBar) {
            progressBar.setAttribute('aria-valuenow', String(prog));
        }
        if (score) {
            score.textContent = String(this.session.score).padStart(4, '0');
        }
        if (drawToggleBtn) {
            drawToggleBtn.setAttribute('aria-pressed', String(this.tracing.drawingActive));
            drawToggleBtn.disabled = Boolean(this.hazards.enabled && this.hazards.water.inputSubmerged);
        }
        if (drawStatusLabel) {
            drawStatusLabel.textContent = this.tracing.drawingActive
                ? 'Draw: Active'
                : 'Draw: Standby';
        }
        if (objectiveText) {
            const req = this.tracing.blueprint.requiredAccuracy;
            const activeMeta = this.tracing.getActiveSectionMeta();
            const prefix = activeMeta
                ? `[${activeMeta.title} (${this.tracing.activeSectionIndex + 1}/3)] `
                : '';
            const secProg = activeMeta ? this.tracing.sectionProgressPercent : prog;
            const secAcc = activeMeta ? this.tracing.sectionAccuracyPercent : acc;

            if (this.tracing.totalUserPoints === 0) {
                objectiveText.textContent =
                    `${prefix}Trace onto the target dial (≥ ${req}% accuracy · Overall ${prog}%).`;
            } else if (this.tracing.excessiveDeviationActive && this.tracing.drawingActive) {
                objectiveText.textContent =
                    `${prefix}Off path! Return to the guide (${secProg}% section · ${secAcc}% accuracy).`;
            } else if (this.tracing.drawingActive) {
                objectiveText.textContent =
                    `${prefix}Tracing — ${secProg}% section (${secAcc}% acc · Overall ${prog}%).`;
            } else if (secProg >= 88 && secAcc < req) {
                objectiveText.textContent =
                    `${prefix}Accuracy ${secAcc}% is below ${req}% — clear or retry section.`;
            } else if (secProg >= 88) {
                objectiveText.textContent = activeMeta && this.tracing.hasMoreSections()
                    ? `${prefix}Section covered — press Enter to lock & advance!`
                    : 'Blueprint covered — click Check Trace or press Enter to complete!';
            } else {
                objectiveText.textContent =
                    `${prefix}Repositioning (${secProg}% section, ${secAcc}% acc) — press Space to draw.`;
            }
        }
    }

    _activateChamberLever(action) {
        if (action === 'scale_down') {
            this.adjustScale(-1);
        } else if (action === 'scale_up') {
            this.adjustScale(1);
        } else if (action === 'toggle_draw') {
            this.toggleDrawing();
        } else if (action === 'clear_trace') {
            this.clearTrace();
        }
    }

    _syncScaleUI() {
        const scale = this.pantograph.scale;
        const submerged = this.hazards.enabled && this.hazards.water.leversSubmerged;
        if (this.hud.scaleValue) {
            this.hud.scaleValue.textContent = submerged ? `${scale.toFixed(2)}×` : `${scale.toFixed(2)}×`;
        }
        if (this.hud.scaleDownBtn) {
            this.hud.scaleDownBtn.disabled =
                submerged || scale <= PANTOGRAPH_CONFIG.minScale + 1e-4;
        }
        if (this.hud.scaleUpBtn) {
            this.hud.scaleUpBtn.disabled =
                submerged || scale >= PANTOGRAPH_CONFIG.maxScale - 1e-4;
        }
    }

    _syncHazardUI() {
        const {
            hazardHud,
            hazardWaterPill,
            hazardWaterPhase,
            hazardWaterCountdown,
            hazardWaterFill,
            hazardWaterLevel,
            hazardLeversPill,
            hazardLeversStatus,
            hazardCoilPill,
            hazardCoilWarning,
            hazardHitsValue,
            hazardObstaclePill,
            hazardObstacleWarning,
            hazardRecoveryPill,
            hazardRecoveryStatus,
            hazardSurvivalPill,
            hazardSurvivalTier,
            hazardSurvivalSpeed,
        } = this.hud;

        const showHazards = this.hazards.enabled && this.state.is(GameState.PLAYING);
        if (hazardHud) {
            hazardHud.classList.toggle('is-hidden', !showHazards);
        }
        if (!this.hazards.enabled) {
            return;
        }

        const water = this.hazards.water;
        if (hazardWaterPill) hazardWaterPill.dataset.phase = water.phase;
        if (hazardWaterPhase) hazardWaterPhase.textContent = water.phase.replace('_', ' ');
        if (hazardWaterCountdown) hazardWaterCountdown.textContent = water.countdownLabel;
        if (hazardWaterFill) hazardWaterFill.style.width = `${water.levelPercent}%`;
        if (hazardWaterLevel) hazardWaterLevel.textContent = `${water.levelPercent}%`;

        if (hazardLeversPill) {
            hazardLeversPill.dataset.alert =
                water.inputSubmerged ? 'danger' : water.leversSubmerged ? 'warn' : '';
        }
        if (hazardLeversStatus) {
            const subNodes = water.submergedNodeIds?.length ?? 0;
            hazardLeversStatus.textContent = water.inputSubmerged
                ? 'NODE FLOODED!'
                : water.leversSubmerged
                    ? (subNodes > 0 ? `Sub (${subNodes} Nodes)` : 'Submerged')
                    : 'Ready';
        }

        const hasSlipping = this.hazards.coils.some((c) => c.isDangerous);
        const hasWarning = this.hazards.coils.some((c) => c.state === CoilState.WARNING);
        const stunned = this.hazards.recoveryStunRemaining > 0;
        const cooldown = this.hazards.collisionCooldown > 0;

        if (hazardCoilPill) {
            if (stunned || hasSlipping) hazardCoilPill.dataset.alert = 'danger';
            else if (hasWarning) hazardCoilPill.dataset.alert = 'warn';
            else hazardCoilPill.dataset.alert = '';
        }
        if (hazardCoilWarning) {
            if (hasSlipping) hazardCoilWarning.textContent = 'COIL SLIP!';
            else if (hasWarning) hazardCoilWarning.textContent = 'COIL WARNING!';
            else if (this.hazards.elapsedTime < HAZARD_CONFIG.startupGraceSeconds) {
                hazardCoilWarning.textContent = 'Safe Prep';
            } else {
                hazardCoilWarning.textContent = 'Clear';
            }
        }
        if (hazardHitsValue) {
            hazardHitsValue.textContent = `Hits: ${this.hazards.hazardHits}/${this.hazards.maxHazardHits}`;
        }

        const obstacles = this.hazards.obstacles ?? [];
        if (hazardObstaclePill) {
            hazardObstaclePill.hidden = obstacles.length === 0;
            if (obstacles.length > 0) {
                const warningObs = obstacles.find((o) => o.state === ObstacleState.WARNING);
                const activeObs = obstacles.find((o) => o.isDangerous);
                const warnNames = {
                    [ObstacleType.GEAR_BARRIER]: 'GEAR WARN!',
                    [ObstacleType.SLIDING_BLOCK]: 'BLOCK WARN!',
                    [ObstacleType.MOVING_PLATFORM]: 'LIFT WARN!',
                    [ObstacleType.PENDULUM_HAMMER]: 'HAMMER WARN!',
                    [ObstacleType.CLOCKWORK_ARM]: 'ARM WARN!',
                };

                if (activeObs) {
                    hazardObstaclePill.dataset.alert = 'danger';
                    if (hazardObstacleWarning) {
                        hazardObstacleWarning.textContent = `${activeObs.label.toUpperCase()}!`;
                    }
                } else if (warningObs) {
                    hazardObstaclePill.dataset.alert = 'warn';
                    if (hazardObstacleWarning) {
                        hazardObstacleWarning.textContent =
                            warnNames[warningObs.type] ?? 'HAZARD WARN!';
                    }
                } else {
                    hazardObstaclePill.dataset.alert = '';
                    if (hazardObstacleWarning) {
                        hazardObstacleWarning.textContent =
                            this.hazards.elapsedTime < HAZARD_CONFIG.startupGraceSeconds
                                ? 'Safe Prep'
                                : 'Clear';
                    }
                }
            }
        }

        if (hazardRecoveryPill) {
            if (stunned) hazardRecoveryPill.dataset.alert = 'danger';
            else if (cooldown) hazardRecoveryPill.dataset.alert = 'warn';
            else hazardRecoveryPill.dataset.alert = '';
        }
        if (hazardRecoveryStatus) {
            if (stunned) {
                hazardRecoveryStatus.textContent =
                    `STUNNED ${this.hazards.recoveryStunRemaining.toFixed(1)}s`;
            } else if (cooldown) {
                hazardRecoveryStatus.textContent =
                    `RECOVERING ${this.hazards.collisionCooldown.toFixed(1)}s`;
            } else {
                hazardRecoveryStatus.textContent = 'Intact';
            }
        }

        if (hazardSurvivalPill) {
            const isL5 = this.currentLevelNumber === 5;
            hazardSurvivalPill.hidden = !isL5;
            if (isL5) {
                const tier = this.hazards.survivalTier ?? 1;
                hazardSurvivalPill.dataset.alert =
                    tier >= 4 ? 'danger' : tier >= 2 ? 'warn' : '';
                if (hazardSurvivalTier) {
                    hazardSurvivalTier.textContent = ['Tier I', 'Tier II', 'Tier III', 'MAX IV'][tier - 1] ?? 'Tier I';
                }
                if (hazardSurvivalSpeed) {
                    hazardSurvivalSpeed.textContent = `${this.hazards.hazardTimeScale.toFixed(2)}×`;
                }
            }
        }
    }

    _syncMuteUI() {
        const { muteBtn, muteLabel } = this.hud;
        if (muteBtn) {
            muteBtn.setAttribute('aria-pressed', String(this.session.muted));
        }
        if (muteLabel) {
            muteLabel.textContent = this.session.muted ? 'Sound: Muted' : 'Sound: On';
        }
    }

    _syncOverlayAndHud() {
        this._syncMuteUI();
        this._syncScaleUI();
        this._syncTracingUI();
        this._syncHazardUI();
        this._updateLiveTelemetry();

        const {
            hudBar,
            hudLevelLabel,
            objectiveBanner,
            tracingDock,
            levelName,
            pauseBtn,
            restartBtn,
            overlay,
            overlayEyebrow,
            overlayTitle,
            overlaySubtitle,
            overlayStars,
            overlayIntroList,
            overlayStats,
            statAccuracy,
            statScore,
            statBestAccuracy,
            statCorrections,
            statStagesPill,
            statStages,
            statCollisionsPill,
            statCollisions,
            statTime,
            scoreBreakdown,
            bdBase,
            bdAccuracy,
            bdEndpoint,
            bdTime,
            bdCorrections,
            bdSurvivalRow,
            bdSurvival,
            overlayObjectives,
            unlockBanner,
            primaryActionBtn,
            replayActionBtn,
            challengesActionBtn,
            secondaryActionBtn,
            stateBadge,
        } = this.hud;

        const isMenu = this.state.is(GameState.MENU);
        const isLoading = this.state.is(GameState.LOADING);
        const isIntro = this.state.is(GameState.LEVEL_INTRO);
        const isPlaying = this.state.is(GameState.PLAYING);

        if (hudBar) {
            hudBar.classList.toggle('is-hidden', isMenu || isLoading || isIntro);
        }
        if (objectiveBanner) {
            objectiveBanner.classList.toggle('is-hidden', !isPlaying);
        }
        if (tracingDock) {
            tracingDock.classList.toggle('is-hidden', !isPlaying);
        }

        this.menu.setVisible(isMenu);

        const levelCfg = LEVELS_REGISTRY[this.currentLevelNumber] ?? LEVELS_REGISTRY[1];
        const levelList = getBlueprintsForLevel(this.currentLevelNumber);

        if (hudLevelLabel) {
            const activeMeta = this.tracing.getActiveSectionMeta();
            hudLevelLabel.textContent = activeMeta
                ? `Level ${levelCfg.number} Finale · Sec ${this.tracing.activeSectionIndex + 1}/3`
                : `Level ${levelCfg.number} · Ch.${this.tracing.blueprint.challengeNumber} (${this.tracing.blueprint.difficulty})`;
        }
        if (levelName) {
            levelName.textContent = this.session.levelName;
        }
        if (stateBadge) {
            stateBadge.textContent = `STATE: ${this.state.current}`;
        }

        const canPause = this.state.isAny(GameState.PLAYING, GameState.PAUSED);
        if (pauseBtn) {
            pauseBtn.disabled = !canPause;
            pauseBtn.textContent = this.state.is(GameState.PAUSED) ? 'Resume' : 'Pause';
        }
        if (restartBtn) {
            restartBtn.disabled = isLoading || isIntro;
        }

        if (!overlay) {
            return;
        }

        if (isPlaying || isMenu) {
            overlay.classList.add('is-hidden');
            overlay.classList.remove('is-grand-finale');
            return;
        }

        overlay.classList.remove('is-hidden');

        const isComplete = this.state.is(GameState.LEVEL_COMPLETE);
        const isFailed = this.state.is(GameState.GAME_OVER);
        const bp = this.tracing.blueprint;
        const isGrandFinale = this.currentLevelNumber === 5 && bp.isFinale;
        const savedRecord = this.progress.getChallengeProgress(bp.id);

        overlay.classList.toggle('is-grand-finale', isComplete && isGrandFinale);

        if (overlayStars) {
            overlayStars.hidden = !isComplete;
            const starNodes = overlayStars.querySelectorAll('.gear-star');
            for (const starEl of starNodes) {
                const idx = Number(starEl.getAttribute('data-star') || 0);
                starEl.classList.toggle('is-earned', isComplete && idx <= this.lastAwardedStars);
            }
        }
        if (overlayIntroList) {
            overlayIntroList.hidden = !isIntro;
            if (isIntro) {
                const items = overlayIntroList.querySelectorAll('li');
                if (items.length >= 3) {
                    if (isGrandFinale) {
                        items[0].innerHTML =
                            'Master all <strong>3 cathedral stages</strong> with the <strong>6-node pantograph</strong>: <em>Stage 1: The Eternal Gear (≥85%) → Stage 2: The Drowning Clock (≥90%) → Stage 3: The Master of Time</em>.';
                        items[1].innerHTML =
                            'Progress from moderate clockwork barriers through rapidly rising floodwater & mainspring coils into the full synchronized hazard gauntlet.';
                        items[2].innerHTML =
                            `Final Rating: <strong>1★ Complete</strong> · <strong>2★ ≥90%</strong> · <strong>3★ ≥97% within ${bp.parTimeSeconds}s</strong>.`;
                    } else if (this.currentLevelNumber === 5) {
                        items[0].innerHTML =
                            'Steer the <strong>6-node master pantograph</strong> via mouse drag or <strong>Arrow / WASD</strong>; watch surging <strong>variable tides</strong> that dynamically lock submerged controls.';
                        items[1].innerHTML =
                            'Evade multi-pattern <strong>mainspring coils</strong>, moving <strong>platform lifts</strong>, hammers, gears, blocks, and sweeping arms as hazard speed escalates.';
                        items[2].innerHTML =
                            `Complete tracing within the survival limit: <strong>1★ ≥${bp.requiredAccuracy}%</strong> · <strong>2★ ≥90%</strong> · <strong>3★ ≥97% within ${bp.parTimeSeconds}s</strong>.`;
                    } else if (this.currentLevelNumber === 4 && bp.isFinale) {
                        items[0].innerHTML =
                            'Complete all <strong>3 sequential stages</strong>: <em>Stage 1: Celestial Outer Ring → Stage 2: The Flooded Gear Network → Stage 3: The Grand Orrery Emblem</em>.';
                        items[1].innerHTML =
                            'Difficulty escalates from <strong>Moderate → High → Extreme</strong> across faster flood tides, multi-track coils, hammers, gears, and sweeping arms.';
                        items[2].innerHTML =
                            `Stars: <strong>1★ ≥${bp.requiredAccuracy}%</strong> · <strong>2★ ≥90%</strong> · <strong>3★ ≥97% within ${bp.parTimeSeconds}s</strong>.`;
                    } else if (this.currentLevelNumber === 4) {
                        items[0].innerHTML =
                            'Steer the <strong>5-node planetary pantograph</strong> (3 central relay hubs) with mouse drag or <strong>Arrow / WASD</strong>; avoid dipping the control handle into rising floodwater.';
                        items[1].innerHTML =
                            'Evade faster <strong>water cycles</strong>, multi-track <strong>mainspring coils</strong>, twin <strong>pendulum hammers</strong>, gears, blocks, and sweeping arms.';
                        items[2].innerHTML =
                            `Achieve <strong>≥${bp.requiredAccuracy}% accuracy</strong> (Bonus: ≥95%, 0 hits, within ${bp.parTimeSeconds}s, zero submerged lockouts).`;
                    } else if (this.currentLevelNumber === 3 && bp.isFinale) {
                        items[0].innerHTML =
                            'Trace all <strong>3 connected sections</strong> sequentially: <em>Outer Gear Assembly → Central Clockwork Pattern → Master Coilworks Emblem</em>.';
                        items[1].innerHTML =
                            'Hazard speed escalates with each completed section — watch warning beacons and avoid collisions.';
                        items[2].innerHTML =
                            `Stars: <strong>1★ ≥${bp.requiredAccuracy}%</strong> · <strong>2★ ≥90%</strong> · <strong>3★ ≥97% within ${bp.parTimeSeconds}s</strong>.`;
                    } else if (this.currentLevelNumber === 3) {
                        items[0].innerHTML =
                            'Steer the <strong>4-node compound pantograph</strong> with mouse drag or <strong>Arrow / WASD</strong>; glowing bronze joints show active alignment.';
                        items[1].innerHTML =
                            'Watch flashing beacons on moving gears, brass blocks, hammers, and clockwork arms before their dangerous sweep.';
                        items[2].innerHTML =
                            `Reach <strong>≥${bp.requiredAccuracy}%</strong> (2★ ≥90% · 3★ ≥97% within ${bp.parTimeSeconds}s) to master the plate.`;
                    } else if (this.currentLevelNumber === 2) {
                        items[0].innerHTML =
                            'Operate the <strong>3-node compound pantograph</strong> using mouse drag or <strong>Arrow / WASD</strong> keys.';
                        items[1].innerHTML =
                            'Press <strong>Space</strong> (or click <strong>Draw: Standby</strong>) to trace the miniature blueprint inside the underground chamber.';
                        items[2].innerHTML =
                            `Keep all linkage arms aligned and reach <strong>${bp.requiredAccuracy}% accuracy</strong> to synchronize the chamber.`;
                    } else {
                        items[0].innerHTML =
                            'Drag the brass <strong>INPUT</strong> handle (or use <strong>Arrow / WASD</strong> keys) to steer the pantograph arms.';
                        items[1].innerHTML =
                            'Press <strong>Space</strong> (or click <strong>Draw: Standby</strong>) to begin tracing the miniature blueprint onto the target dial.';
                        items[2].innerHTML =
                            `Pause drawing anytime to reposition without stray lines, then reach <strong>${bp.requiredAccuracy}% accuracy</strong> to finish.`;
                    }
                }
            }
        }
        if (overlayStats) {
            overlayStats.hidden = !(isComplete || isFailed);
            if (statAccuracy) statAccuracy.textContent = `${this.tracing.accuracyPercent}%`;
            if (statScore) statScore.textContent = String(this.session.score);
            if (statBestAccuracy) {
                const prevBest = this.lastPreviousBest;
                if (isGrandFinale && isComplete) {
                    const bestAcc = Math.max(savedRecord.bestAccuracy, this.tracing.accuracyPercent);
                    const bestScore = Math.max(savedRecord.bestScore, this.session.score);
                    statBestAccuracy.textContent = `${bestAcc}% (${bestScore})`;
                } else {
                    statBestAccuracy.textContent =
                        isComplete && prevBest && prevBest.completed
                            ? `${prevBest.bestAccuracy}% (${prevBest.bestScore})`
                            : `${savedRecord.bestAccuracy}%`;
                }
            }
            if (statCorrections) statCorrections.textContent = String(this.tracing.correctionCount);
            if (statStagesPill) {
                const hasStages = Array.isArray(bp.sections) && bp.sections.length > 1;
                statStagesPill.hidden = !hasStages;
                if (hasStages && statStages) {
                    const doneCount = isComplete
                        ? bp.sections.length
                        : this.tracing.completedSections.length;
                    statStages.textContent = `${doneCount}/${bp.sections.length}`;
                }
            }
            if (statCollisionsPill) {
                const showHits = this.currentLevelNumber >= 2;
                statCollisionsPill.hidden = !showHits;
                if (showHits && statCollisions) {
                    statCollisions.textContent = String(this.hazards.hazardHits);
                }
            }
            if (statTime) statTime.textContent = formatTimer(this.session.elapsedSeconds);
        }
        if (scoreBreakdown) {
            const showBreakdown = isComplete && Boolean(this.lastScoreBreakdown);
            scoreBreakdown.hidden = !showBreakdown;
            if (showBreakdown && this.lastScoreBreakdown) {
                if (bdBase) bdBase.textContent = `+${this.lastScoreBreakdown.baseScore ?? 250}`;
                if (bdAccuracy) {
                    bdAccuracy.textContent = `+${this.lastScoreBreakdown.accuracyBonus ?? this.lastScoreBreakdown.accuracyScore ?? 0}`;
                }
                if (bdEndpoint) bdEndpoint.textContent = `+${this.lastScoreBreakdown.endpointBonus ?? 0}`;
                if (bdTime) bdTime.textContent = `+${this.lastScoreBreakdown.timeBonus ?? 0}`;
                if (bdCorrections) bdCorrections.textContent = `+${this.lastScoreBreakdown.correctionBonus ?? 0}`;
                const survBonus = this.lastScoreBreakdown.survivalBonus ?? 0;
                if (bdSurvivalRow) bdSurvivalRow.hidden = survBonus <= 0;
                if (bdSurvival) bdSurvival.textContent = `+${survBonus}`;
            }
        }
        if (overlayObjectives) {
            const showObjs = isComplete && Boolean(this.lastObjectives);
            overlayObjectives.hidden = !showObjs;
            if (showObjs && this.lastObjectives) {
                const rows = [
                    { label: 'Zero Hazard Hits', met: this.lastObjectives.noHazardHitsMet },
                    { label: 'Precision ≥ 95%', met: this.lastObjectives.highAccuracy95Met },
                    { label: `Within ${bp.parTimeSeconds}s Par`, met: this.lastObjectives.withinParTimeMet },
                    { label: 'Controls Uninterrupted', met: this.lastObjectives.noControlNodeLossMet },
                ];
                overlayObjectives.replaceChildren(
                    ...rows.map((r) => {
                        const li = document.createElement('li');
                        li.className = r.met ? 'is-met' : '';
                        li.textContent = `${r.met ? '✓' : '○'} ${r.label}`;
                        return li;
                    })
                );
            }
        }
        if (unlockBanner) {
            const unlockedLevelNum =
                this.lastUnlockedNextLevelNumber ?? (this.lastUnlockedLevel2 ? 2 : null);
            const hasUnlock =
                isComplete &&
                (isGrandFinale ||
                    this.lastUnlockedNextIndex !== null ||
                    unlockedLevelNum !== null);
            unlockBanner.hidden = !hasUnlock;
            if (hasUnlock) {
                if (isGrandFinale) {
                    unlockBanner.textContent =
                        'Unlocked Commendation: MASTER OF TIME · All Chambers & Archives Complete!';
                } else if (unlockedLevelNum === 5) {
                    unlockBanner.textContent =
                        'Unlocked: Level 5 — The Grand Horology!';
                } else if (unlockedLevelNum === 4) {
                    unlockBanner.textContent =
                        'Unlocked: Level 4 — The Flooded Orrery!';
                } else if (unlockedLevelNum === 3) {
                    unlockBanner.textContent =
                        'Unlocked: Level 3 — The Coilworks Labyrinth!';
                } else if (unlockedLevelNum === 2) {
                    unlockBanner.textContent =
                        'Unlocked: Level 2 — The Rising Chamber!';
                } else if (this.lastUnlockedNextIndex !== null) {
                    const unlockedBp = levelList[this.lastUnlockedNextIndex];
                    unlockBanner.textContent =
                        `Unlocked: Challenge ${unlockedBp.challengeNumber} — ${unlockedBp.title}!`;
                }
            }
        }

        const hasNextChallenge = this.currentChallengeIndex + 1 < levelList.length;
        const levelSummary = this.progress.getLevelSummary(this.currentLevelNumber);

        let completeTitle = 'CHALLENGE COMPLETE';
        let completeSubtitle = `Earned ${this.lastAwardedStars} of 3 Mechanical Gears (1★ Complete · 2★ ≥90% · 3★ ≥97% in ${bp.parTimeSeconds}s).`;
        let completePrimaryText = hasNextChallenge ? 'Next Challenge' : 'Continue';

        if (isComplete && !hasNextChallenge && (this.lastLevelAllCompleted || bp.isFinale)) {
            if (this.currentLevelNumber === 1) {
                completeTitle = 'LEVEL 1 COMPLETE';
                completeSubtitle =
                    `All 5 Level 1 challenges mastered! (${levelSummary.totalStars}/${levelSummary.maxStars} Gears · Score ${levelSummary.totalScore})`;
                completePrimaryText = 'Enter Level 2';
            } else if (this.currentLevelNumber === 2) {
                completeTitle = 'LEVEL 2 COMPLETE';
                completeSubtitle =
                    `The Rising Chamber synchronized! (${levelSummary.totalStars}/${levelSummary.maxStars} Gears · Score ${levelSummary.totalScore})`;
                completePrimaryText = this.progress.isLevelUnlocked(3)
                    ? 'Enter Level 3'
                    : 'Continue';
            } else if (this.currentLevelNumber === 3) {
                completeTitle = 'LEVEL 3 COMPLETE — COILWORKS MASTERED';
                completeSubtitle =
                    `Master Coilworks Blueprint complete! ${this.lastAwardedStars}/3 Stars · Level Total: ${levelSummary.totalStars}/${levelSummary.maxStars} Stars · Score ${levelSummary.totalScore}`;
                completePrimaryText = this.progress.isLevelUnlocked(4)
                    ? 'Enter Level 4'
                    : 'Continue';
            } else if (this.currentLevelNumber === 4) {
                completeTitle = 'LEVEL 4 COMPLETE — ORRERY FINALE MASTERED';
                completeSubtitle =
                    `Drowned Celestial Masterpiece complete! ${this.lastAwardedStars}/3 Stars · Level Total: ${levelSummary.totalStars}/${levelSummary.maxStars} Stars · Score ${levelSummary.totalScore}`;
                completePrimaryText = this.progress.isLevelUnlocked(5)
                    ? 'Enter Level 5'
                    : 'Continue';
            } else if (this.currentLevelNumber === 5) {
                const campaign = this.progress.getCampaignSummary();
                completeTitle = 'MASTER OF TIME';
                completeSubtitle =
                    `The Grand Horology synchronized across 3/3 Finale stages! ` +
                    `${this.lastAwardedStars}/3 Stars · Collisions: ${this.hazards.hazardHits} · ` +
                    `Campaign: ${campaign.totalStars}/${campaign.maxStars} Stars · Score ${campaign.totalScore}`;
                completePrimaryText = 'View Challenges';
            }
        }

        const configs = {
            [GameState.LOADING]: {
                eyebrow: 'Calibrating Movement',
                title: 'Horology Pantograph',
                subtitle: 'Winding mainspring and inspecting brass clockwork...',
                primaryText: '',
                showPrimary: false,
                showReplay: false,
                showChallenges: false,
                showSecondary: false,
            },
            [GameState.LEVEL_INTRO]: {
                eyebrow: isGrandFinale
                    ? 'Final Challenge · 6-Node Grand Horology'
                    : `Level ${levelCfg.number} · Challenge ${bp.challengeNumber} of ${levelList.length} (${bp.difficulty})`,
                title: bp.title.toUpperCase(),
                subtitle: savedRecord.completed
                    ? `${bp.description} Best: ${savedRecord.bestAccuracy}% · Score: ${savedRecord.bestScore} (${savedRecord.bestStars}/3 Gears)`
                    : `${bp.description} Required Accuracy: ≥ ${bp.requiredAccuracy}%.`,
                primaryText: isGrandFinale
                    ? 'Start Final Challenge'
                    : `Begin Challenge ${bp.challengeNumber}`,
                showPrimary: true,
                showReplay: false,
                showChallenges: true,
                showSecondary: true,
            },
            [GameState.PAUSED]: {
                eyebrow: 'Escapement Halted',
                title: 'Movement Paused',
                subtitle: 'Press Escape or Resume to continue tracing.',
                primaryText: 'Resume',
                showPrimary: true,
                showReplay: false,
                showChallenges: true,
                showSecondary: true,
            },
            [GameState.LEVEL_COMPLETE]: {
                eyebrow: isGrandFinale
                    ? 'The Grand Horology Synchronized · Chronometer Complete'
                    : `${levelCfg.name} · Ch.${bp.challengeNumber}`,
                title: completeTitle,
                subtitle: completeSubtitle,
                primaryText: completePrimaryText,
                showPrimary: true,
                showReplay: true,
                showChallenges: true,
                showSecondary: true,
            },
            [GameState.GAME_OVER]: {
                eyebrow: `${levelCfg.name} · Ch.${bp.challengeNumber}`,
                title: 'Attempt Failed',
                subtitle: this._formatFailureReason(),
                primaryText: 'Retry Challenge',
                showPrimary: true,
                showReplay: false,
                showChallenges: true,
                showSecondary: true,
            },
        };

        const view = configs[this.state.current] ?? configs[GameState.PAUSED];
        if (overlayEyebrow) overlayEyebrow.textContent = view.eyebrow;
        if (overlayTitle) overlayTitle.textContent = view.title;
        if (overlaySubtitle) overlaySubtitle.textContent = view.subtitle;
        if (primaryActionBtn) {
            primaryActionBtn.hidden = !view.showPrimary;
            primaryActionBtn.textContent = view.primaryText;
        }
        if (replayActionBtn) {
            replayActionBtn.hidden = !view.showReplay;
        }
        if (challengesActionBtn) {
            challengesActionBtn.hidden = !view.showChallenges;
        }
        if (secondaryActionBtn) {
            secondaryActionBtn.hidden = !view.showSecondary;
        }
    }

    /**
     * @returns {string}
     */
    _formatFailureReason() {
        if (this.session.failureReasonOverride) {
            return this.session.failureReasonOverride;
        }
        const evalResult = this.tracing.lastEvaluation;
        const required = this.tracing.blueprint.requiredAccuracy;
        if (!evalResult || evalResult.reason === 'no_trace') {
            return 'Activate Draw (Space) and trace the blueprint before checking.';
        }
        if (evalResult.reason === 'missing_sections') {
            return `Missing sections detected (${evalResult.progressPercent}% traced, ${evalResult.accuracyPercent}% accuracy).`;
        }
        return `Accuracy ${evalResult.accuracyPercent}% is below required ${required}% (${evalResult.offTrackCount} off-path points).`;
    }

    _updateLiveTelemetry() {
        if (this.hud.timerLabel) {
            this.hud.timerLabel.textContent = this.survivalTimeLimit !== null ? 'Remaining' : 'Time';
        }
        if (this.hud.timer) {
            if (this.survivalTimeLimit !== null) {
                const remaining = Math.max(0, this.survivalTimeLimit - this.session.elapsedSeconds);
                this.hud.timer.textContent = formatTimer(remaining);
                if (this.hud.timerGroup) {
                    this.hud.timerGroup.dataset.urgent = String(
                        this.state.is(GameState.PLAYING) && remaining <= 15
                    );
                }
            } else {
                this.hud.timer.textContent = formatTimer(this.session.elapsedSeconds);
                if (this.hud.timerGroup) {
                    delete this.hud.timerGroup.dataset.urgent;
                }
            }
        }
        if (this.hud.pantographReadout) {
            if (this.state.isAny(GameState.MENU, GameState.LOADING)) {
                this.hud.pantographReadout.textContent = 'Pantograph: Standby';
            } else {
                const { input, output, scale } = this.pantograph;
                this.hud.pantographReadout.textContent =
                    `In (${Math.round(input.x)}, ${Math.round(input.y)}) → Out (${Math.round(output.x)}, ${Math.round(output.y)}) · ${scale.toFixed(2)}×`;
            }
        }
        if (this.hud.pointerReadout) {
            const { x, y, isDown, isInside } = this.input.mouse;
            if (!isInside) {
                this.hud.pointerReadout.textContent = 'Pointer: —';
            } else {
                const pressTag = isDown ? ' [PRESSED]' : '';
                this.hud.pointerReadout.textContent =
                    `Pointer: ${Math.round(x)}, ${Math.round(y)}${pressTag}`;
            }
        }
    }
}

/**
 * Formats seconds as MM:SS.d for the HUD timer.
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatTimer(totalSeconds) {
    const safe = Math.max(0, totalSeconds);
    const minutes = Math.floor(safe / 60);
    const seconds = Math.floor(safe % 60);
    const tenths = Math.floor((safe * 10) % 10);

    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}
