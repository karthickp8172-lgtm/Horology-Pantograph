import { Game } from './game.js';

/**
 * Application entry point for Horology Pantograph.
 * Queries required DOM nodes and initializes the game loop once.
 */
function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error('Required <canvas id="game-canvas"> element was not found.');
    }

    const stageElement = document.getElementById('game-stage');
    const menuLayer = document.getElementById('menu-layer');

    const game = new Game({
        canvas,
        stageElement,
        menuLayer,
        hudElements: {
            hudBar: document.getElementById('hud'),
            hudLevelLabel: document.getElementById('hud-level-label'),
            objectiveBanner: document.getElementById('hud-objective-banner'),
            objectiveText: document.getElementById('hud-objective-text'),
            hazardHud: document.getElementById('hazard-hud'),
            hazardWaterPill: document.getElementById('hazard-water-pill'),
            hazardWaterPhase: document.getElementById('hazard-water-phase'),
            hazardWaterCountdown: document.getElementById('hazard-water-countdown'),
            hazardWaterFill: document.getElementById('hazard-water-fill'),
            hazardWaterLevel: document.getElementById('hazard-water-level'),
            hazardLeversPill: document.getElementById('hazard-levers-pill'),
            hazardLeversStatus: document.getElementById('hazard-levers-status'),
            hazardCoilPill: document.getElementById('hazard-coil-pill'),
            hazardCoilWarning: document.getElementById('hazard-coil-warning'),
            hazardHitsValue: document.getElementById('hazard-hits-value'),
            hazardObstaclePill: document.getElementById('hazard-obstacle-pill'),
            hazardObstacleWarning: document.getElementById('hazard-obstacle-warning'),
            hazardRecoveryPill: document.getElementById('hazard-recovery-pill'),
            hazardRecoveryStatus: document.getElementById('hazard-recovery-status'),
            hazardSurvivalPill: document.getElementById('hazard-survival-pill'),
            hazardSurvivalTier: document.getElementById('hazard-survival-tier'),
            hazardSurvivalSpeed: document.getElementById('hazard-survival-speed'),
            tracingDock: document.getElementById('tracing-dock'),
            levelName: document.getElementById('hud-level-name'),
            timerGroup: document.getElementById('hud-timer-group'),
            timerLabel: document.getElementById('hud-timer-label'),
            timer: document.getElementById('hud-timer'),
            score: document.getElementById('hud-score'),
            scaleValue: document.getElementById('hud-scale-value'),
            scaleDownBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-scale-down')),
            scaleUpBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-scale-up')),
            accuracyValue: document.getElementById('hud-accuracy-value'),
            accuracyGroup: document.querySelector('.hud-accuracy'),
            progressLabel: document.getElementById('hud-progress-label'),
            progressFill: document.getElementById('hud-progress-fill'),
            progressBar: document.getElementById('hud-progress-bar'),
            drawToggleBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-draw-toggle')),
            drawStatusLabel: document.getElementById('draw-status-label'),
            clearTraceBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-clear-trace')),
            checkTraceBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-check-trace')),
            muteBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-mute')),
            muteLabel: document.getElementById('mute-label'),
            restartBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-restart')),
            pauseBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-pause')),
            overlay: document.getElementById('state-overlay'),
            overlayEyebrow: document.getElementById('overlay-eyebrow'),
            overlayTitle: document.getElementById('overlay-title'),
            overlaySubtitle: document.getElementById('overlay-subtitle'),
            overlayStars: document.getElementById('overlay-stars'),
            overlayIntroList: document.getElementById('overlay-intro-list'),
            overlayStats: document.getElementById('overlay-stats'),
            statAccuracy: document.getElementById('stat-accuracy'),
            statScore: document.getElementById('stat-score'),
            statBestAccuracy: document.getElementById('stat-best-accuracy'),
            statCorrections: document.getElementById('stat-corrections'),
            statStagesPill: document.getElementById('stat-stages-pill'),
            statStages: document.getElementById('stat-stages'),
            statCollisionsPill: document.getElementById('stat-collisions-pill'),
            statCollisions: document.getElementById('stat-collisions'),
            statTime: document.getElementById('stat-time'),
            scoreBreakdown: document.getElementById('overlay-score-breakdown'),
            bdBase: document.getElementById('bd-base'),
            bdAccuracy: document.getElementById('bd-accuracy'),
            bdEndpoint: document.getElementById('bd-endpoint'),
            bdTime: document.getElementById('bd-time'),
            bdCorrections: document.getElementById('bd-corrections'),
            bdSurvivalRow: document.getElementById('bd-survival-row'),
            bdSurvival: document.getElementById('bd-survival'),
            overlayObjectives: document.getElementById('overlay-objectives'),
            unlockBanner: document.getElementById('overlay-unlock-banner'),
            primaryActionBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-primary-action')),
            replayActionBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-replay-action')),
            challengesActionBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-challenges-action')),
            secondaryActionBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-secondary-action')),
            stateBadge: document.getElementById('status-state-badge'),
            pantographReadout: document.getElementById('status-pantograph-readout'),
            pointerReadout: document.getElementById('status-pointer-readout'),
        },
    });

    game.start();

    window.addEventListener(
        'beforeunload',
        () => {
            game.destroy();
        },
        { once: true }
    );
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
    bootstrap();
}
