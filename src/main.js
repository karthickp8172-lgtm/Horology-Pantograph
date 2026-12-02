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
            levelName: document.getElementById('hud-level-name'),
            timer: document.getElementById('hud-timer'),
            score: document.getElementById('hud-score'),
            scaleValue: document.getElementById('hud-scale-value'),
            scaleDownBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-scale-down')),
            scaleUpBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-scale-up')),
            progressLabel: document.getElementById('hud-progress-label'),
            progressFill: document.getElementById('hud-progress-fill'),
            progressBar: document.getElementById('hud-progress-bar'),
            muteBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-mute')),
            muteLabel: document.getElementById('mute-label'),
            restartBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-restart')),
            pauseBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-pause')),
            overlay: document.getElementById('state-overlay'),
            overlayEyebrow: document.getElementById('overlay-eyebrow'),
            overlayTitle: document.getElementById('overlay-title'),
            overlaySubtitle: document.getElementById('overlay-subtitle'),
            primaryActionBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('btn-primary-action')),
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
