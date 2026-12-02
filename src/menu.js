import { BLUEPRINT_LIBRARY, buildBlueprintPreviewPath } from './blueprint.js';

export const MenuScreen = Object.freeze({
    MAIN: 'MAIN',
    CHALLENGES: 'CHALLENGES',
    LEVEL_SELECT: 'LEVEL_SELECT',
    HOW_TO_PLAY: 'HOW_TO_PLAY',
    SETTINGS: 'SETTINGS',
    CREDITS: 'CREDITS',
});

const VALID_SCREENS = new Set(Object.values(MenuScreen));

/**
 * Manages the Phase 02 Main Menu navigation, sub-screen transitions,
 * settings controls binding, and clean event listener lifecycle.
 */
export class MenuController {
    /**
     * @param {{
     *   menuLayer: HTMLElement | null,
     *   settings: import('./settings.js').SettingsManager,
     *   progress?: import('./progress.js').ProgressManager | null,
     *   onPlay: () => void,
     *   onInteractionSound: () => void,
     * }} options
     */
    constructor({ menuLayer, settings, progress = null, onPlay, onInteractionSound }) {
        this.menuLayer = menuLayer;
        this.settings = settings;
        this.progress = progress;
        this.onPlay = onPlay;
        this.onInteractionSound = onInteractionSound;

        this.activeScreen = MenuScreen.MAIN;
        this._isVisible = false;
        this._abortController = null;
        this._unsubscribeSettings = null;
        this._fullscreenHintTimer = null;

        this._screens = new Map();
        this._collectElements();
        this._bindEvents();
        this.syncSettingsUI(this.settings.get());
    }

    _collectElements() {
        if (!this.menuLayer) {
            return;
        }

        const screenNodes = this.menuLayer.querySelectorAll('[data-menu-screen]');
        for (const node of screenNodes) {
            if (node instanceof HTMLElement && node.dataset.menuScreen) {
                this._screens.set(node.dataset.menuScreen, node);
            }
        }

        this._musicSlider = /** @type {HTMLInputElement | null} */ (
            this.menuLayer.querySelector('#setting-music-volume')
        );
        this._musicReadout = this.menuLayer.querySelector('#setting-music-value');
        this._sfxSlider = /** @type {HTMLInputElement | null} */ (
            this.menuLayer.querySelector('#setting-sfx-volume')
        );
        this._sfxReadout = this.menuLayer.querySelector('#setting-sfx-value');
        this._fullscreenBtn = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#setting-fullscreen-btn')
        );
        this._fullscreenStatus = this.menuLayer.querySelector('#setting-fullscreen-status');
        this._fullscreenNote = this.menuLayer.querySelector('#setting-fullscreen-note');
        this._level1ProgressSummary = this.menuLayer.querySelector('#level-1-progress-summary');
        this._challengeCardsList = this.menuLayer.querySelector('#challenge-cards-list');
        this._summaryCompleted = this.menuLayer.querySelector('#summary-completed');
        this._summaryStars = this.menuLayer.querySelector('#summary-stars');
        this._summaryScore = this.menuLayer.querySelector('#summary-score');
    }

    _bindEvents() {
        if (!this.menuLayer) {
            return;
        }

        this._abortController = new AbortController();
        const { signal } = this._abortController;

        // Delegated click handler prevents duplicate per-button listeners.
        this.menuLayer.addEventListener(
            'click',
            (event) => {
                const target = event.target;
                if (!(target instanceof Element)) {
                    return;
                }
                const actionEl = target.closest('[data-menu-action]');
                if (!(actionEl instanceof HTMLElement)) {
                    return;
                }

                const action = actionEl.dataset.menuAction;
                this.onInteractionSound();

                if (action === 'play') {
                    this.onPlay(0);
                } else if (action === 'play-challenge') {
                    const idx = Number(actionEl.dataset.challengeIndex ?? 0);
                    if (Number.isInteger(idx) && idx >= 0 && idx < BLUEPRINT_LIBRARY.length) {
                        const bp = BLUEPRINT_LIBRARY[idx];
                        const unlocked = this.progress
                            ? this.progress.getChallengeProgress(bp.id).unlocked
                            : idx === 0;
                        if (unlocked) {
                            this.onPlay(idx);
                        }
                    }
                } else if (action === 'navigate') {
                    const dest = actionEl.dataset.menuTarget;
                    if (dest && VALID_SCREENS.has(dest)) {
                        this.setScreen(dest);
                    }
                } else if (action === 'toggle-fullscreen') {
                    void this._handleFullscreenToggle();
                }
            },
            { signal }
        );

        this._musicSlider?.addEventListener(
            'input',
            () => {
                if (this._musicSlider) {
                    this.settings.setMusicVolume(Number(this._musicSlider.value));
                }
            },
            { signal }
        );

        this._sfxSlider?.addEventListener(
            'input',
            () => {
                if (this._sfxSlider) {
                    this.settings.setSfxVolume(Number(this._sfxSlider.value));
                }
            },
            { signal }
        );

        this._sfxSlider?.addEventListener(
            'change',
            () => {
                this.onInteractionSound();
            },
            { signal }
        );

        this._unsubscribeSettings = this.settings.onChange((values) => {
            this.syncSettingsUI(values);
        });
    }

    async _handleFullscreenToggle() {
        const result = await this.settings.toggleFullscreen();
        if (!result.supported && this._fullscreenNote) {
            this._fullscreenNote.textContent =
                'Fullscreen is unavailable in this browser context.';
            if (this._fullscreenHintTimer !== null) {
                window.clearTimeout(this._fullscreenHintTimer);
            }
            this._fullscreenHintTimer = window.setTimeout(() => {
                if (this._fullscreenNote) {
                    this._fullscreenNote.textContent = '';
                }
                this._fullscreenHintTimer = null;
            }, 3000);
        }
    }

    /**
     * Shows or hides the menu overlay cleanly on state changes.
     * @param {boolean} visible
     */
    setVisible(visible) {
        if (!this.menuLayer) {
            return;
        }
        this._isVisible = visible;
        this.menuLayer.classList.toggle('is-hidden', !visible);
        this.menuLayer.setAttribute('aria-hidden', String(!visible));

        if (visible) {
            this.setScreen(MenuScreen.MAIN);
        }
    }

    /**
     * Switches between the Main Menu and its sub-screens cleanly.
     * @param {string} screenName
     */
    setScreen(screenName) {
        if (!VALID_SCREENS.has(screenName)) {
            return;
        }
        this.activeScreen = screenName;

        for (const [key, element] of this._screens.entries()) {
            const isActive = key === screenName;
            element.classList.toggle('is-active', isActive);
            element.hidden = !isActive;
        }

        if (screenName === MenuScreen.SETTINGS) {
            this.syncSettingsUI(this.settings.get());
        } else if (screenName === MenuScreen.LEVEL_SELECT) {
            this.syncProgressUI();
        } else if (screenName === MenuScreen.CHALLENGES) {
            this.syncChallengesUI();
        }
    }

    /**
     * Renders the five Level 1 challenge cards with SVG blueprint previews,
     * difficulty pills, best accuracy/score, stars, and unlock status.
     */
    syncChallengesUI() {
        if (!this._challengeCardsList || !this.progress) {
            return;
        }

        const summary = this.progress.getLevelSummary();
        if (this._summaryCompleted) {
            this._summaryCompleted.textContent = `${summary.completedCount}/${summary.totalChallenges}`;
        }
        if (this._summaryStars) {
            this._summaryStars.textContent = `${summary.totalStars}/${summary.maxStars}`;
        }
        if (this._summaryScore) {
            this._summaryScore.textContent = String(summary.totalScore);
        }

        const fragment = document.createDocumentFragment();
        const svgNs = 'http://www.w3.org/2000/svg';

        BLUEPRINT_LIBRARY.forEach((bp, idx) => {
            const rec = this.progress.getChallengeProgress(bp.id);

            const card = document.createElement('article');
            card.className = 'challenge-card';
            if (rec.completed) card.classList.add('is-completed');
            if (!rec.unlocked) card.classList.add('is-locked');
            card.dataset.challengeId = bp.id;

            // Blueprint SVG Preview
            const previewWrap = document.createElement('div');
            previewWrap.className = 'challenge-preview';
            const svg = document.createElementNS(svgNs, 'svg');
            svg.setAttribute('viewBox', '0 0 52 52');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS(svgNs, 'path');
            path.setAttribute('d', buildBlueprintPreviewPath(bp, 52));
            svg.appendChild(path);
            previewWrap.appendChild(svg);

            // Title, Difficulty, Stats
            const meta = document.createElement('div');
            meta.className = 'challenge-meta';

            const header = document.createElement('div');
            header.className = 'challenge-header';
            const title = document.createElement('h3');
            title.className = 'challenge-title';
            title.textContent = `${bp.challengeNumber}. ${bp.title}`;
            const diff = document.createElement('span');
            diff.className = 'diff-pill';
            diff.dataset.diff = bp.difficulty;
            diff.textContent = bp.difficulty;
            header.append(title, diff);

            const stats = document.createElement('div');
            stats.className = 'challenge-stats-line';
            const starsStr = '★'.repeat(rec.bestStars) + '☆'.repeat(3 - rec.bestStars);
            const starsSpan = document.createElement('span');
            starsSpan.className = 'challenge-stars';
            starsSpan.textContent = starsStr;

            const accSpan = document.createElement('span');
            accSpan.textContent = rec.completed
                ? `Best: ${rec.bestAccuracy}%`
                : `Target: ≥${bp.requiredAccuracy}%`;

            const scoreSpan = document.createElement('span');
            scoreSpan.textContent = `Score: ${rec.bestScore}`;

            stats.append(starsSpan, accSpan, scoreSpan);
            meta.append(header, stats);

            // Action & Status
            const actionWrap = document.createElement('div');
            actionWrap.className = 'challenge-action';

            const statusTag = document.createElement('span');
            statusTag.className = 'challenge-status-tag';
            statusTag.textContent = rec.completed
                ? 'Completed'
                : rec.unlocked
                    ? 'Unlocked'
                    : 'Locked';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = rec.unlocked ? 'primary-btn level-launch-btn' : 'secondary-btn level-launch-btn';
            btn.id = `btn-challenge-${bp.challengeNumber}`;
            btn.dataset.menuAction = 'play-challenge';
            btn.dataset.challengeIndex = String(idx);
            btn.disabled = !rec.unlocked;
            btn.textContent = rec.completed ? 'Replay' : rec.unlocked ? 'Play' : 'Locked';

            actionWrap.append(statusTag, btn);
            card.append(previewWrap, meta, actionWrap);
            fragment.appendChild(card);
        });

        this._challengeCardsList.replaceChildren(fragment);
    }

    /**
     * Displays saved Level 1 completion & best accuracy on the Level Select card.
     */
    syncProgressUI() {
        if (!this._level1ProgressSummary || !this.progress) {
            return;
        }
        const summary = this.progress.getLevelSummary();
        if (summary.completedCount > 0) {
            this._level1ProgressSummary.textContent =
                `Completed: ${summary.completedCount}/${summary.totalChallenges} · Stars: ${summary.totalStars}/${summary.maxStars} · Total Score: ${summary.totalScore}`;
        } else {
            this._level1ProgressSummary.textContent =
                'Trace five progressive blueprints in the pocketwatch gear chamber.';
        }
    }

    /**
     * Handles Escape key navigation inside the menu hierarchy.
     * @returns {boolean} True if Escape consumed to return to MAIN.
     */
    handleEscape() {
        if (!this._isVisible || this.activeScreen === MenuScreen.MAIN) {
            return false;
        }
        this.onInteractionSound();
        this.setScreen(MenuScreen.MAIN);
        return true;
    }

    /**
     * Updates Settings UI controls from persisted state.
     * @param {{ musicVolume: number, sfxVolume: number, fullscreen: boolean }} values
     */
    syncSettingsUI(values) {
        if (this._musicSlider) {
            this._musicSlider.value = String(values.musicVolume);
        }
        if (this._musicReadout) {
            this._musicReadout.textContent = `${values.musicVolume}%`;
        }
        if (this._sfxSlider) {
            this._sfxSlider.value = String(values.sfxVolume);
        }
        if (this._sfxReadout) {
            this._sfxReadout.textContent = `${values.sfxVolume}%`;
        }
        if (this._fullscreenBtn) {
            this._fullscreenBtn.setAttribute('aria-pressed', String(values.fullscreen));
        }
        if (this._fullscreenStatus) {
            this._fullscreenStatus.textContent = values.fullscreen ? 'On' : 'Off';
        }
    }

    destroy() {
        if (this._abortController) {
            this._abortController.abort();
            this._abortController = null;
        }
        if (this._unsubscribeSettings) {
            this._unsubscribeSettings();
            this._unsubscribeSettings = null;
        }
        if (this._fullscreenHintTimer !== null) {
            window.clearTimeout(this._fullscreenHintTimer);
            this._fullscreenHintTimer = null;
        }
        this._screens.clear();
    }
}
