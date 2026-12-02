import { buildBlueprintPreviewPath, getBlueprintsForLevel } from './blueprint.js';
import { LEVELS_REGISTRY } from './config.js';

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
 * Manages Main Menu navigation, level/challenge selection cards,
 * settings controls binding, and clean event listener lifecycle.
 */
export class MenuController {
    /**
     * @param {{
     *   menuLayer: HTMLElement | null,
     *   settings: import('./settings.js').SettingsManager,
     *   progress?: import('./progress.js').ProgressManager | null,
     *   onPlay: (levelNumber: number, challengeIndex: number) => void,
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
        this.activeLevelNumber = 1;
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
        this._level2Card = this.menuLayer.querySelector('#level-2-card');
        this._level2ProgressSummary = this.menuLayer.querySelector('#level-2-progress-summary');
        this._level2PlayBtn = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#level-select-play-2')
        );
        this._level2LockBadge = this.menuLayer.querySelector('#level-2-lock-badge');

        this._level3Card = this.menuLayer.querySelector('#level-3-card');
        this._level3ProgressSummary = this.menuLayer.querySelector('#level-3-progress-summary');
        this._level3PlayBtn = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#level-select-play-3')
        );
        this._level3LockBadge = this.menuLayer.querySelector('#level-3-lock-badge');

        this._level4Card = this.menuLayer.querySelector('#level-4-card');
        this._level4ProgressSummary = this.menuLayer.querySelector('#level-4-progress-summary');
        this._level4PlayBtn = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#level-select-play-4')
        );
        this._level4LockBadge = this.menuLayer.querySelector('#level-4-lock-badge');

        this._level5Card = this.menuLayer.querySelector('#level-5-card');
        this._level5ProgressSummary = this.menuLayer.querySelector('#level-5-progress-summary');
        this._level5PlayBtn = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#level-select-play-5')
        );
        this._level5LockBadge = this.menuLayer.querySelector('#level-5-lock-badge');

        this._challengesEyebrow = this.menuLayer.querySelector('#challenges-level-eyebrow');
        this._tabLevel1 = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#tab-level-1')
        );
        this._tabLevel2 = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#tab-level-2')
        );
        this._tabLevel3 = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#tab-level-3')
        );
        this._tabLevel4 = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#tab-level-4')
        );
        this._tabLevel5 = /** @type {HTMLButtonElement | null} */ (
            this.menuLayer.querySelector('#tab-level-5')
        );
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
                    this.onPlay(this.activeLevelNumber, 0);
                } else if (action === 'open-level') {
                    const lvl = Number(actionEl.dataset.levelNumber ?? 1);
                    if (this.progress?.isLevelUnlocked(lvl) || lvl === 1) {
                        this.activeLevelNumber = lvl;
                        this.setScreen(MenuScreen.CHALLENGES);
                    }
                } else if (action === 'play-challenge') {
                    const idx = Number(actionEl.dataset.challengeIndex ?? 0);
                    const list = getBlueprintsForLevel(this.activeLevelNumber);
                    if (Number.isInteger(idx) && idx >= 0 && idx < list.length) {
                        const bp = list[idx];
                        const unlocked = this.progress
                            ? this.progress.getChallengeProgress(bp.id).unlocked
                            : idx === 0;
                        if (unlocked) {
                            this.onPlay(this.activeLevelNumber, idx);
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
     * @param {number} [levelNumber]
     */
    setScreen(screenName, levelNumber = this.activeLevelNumber) {
        if (!VALID_SCREENS.has(screenName)) {
            return;
        }
        if (this.progress?.isLevelUnlocked(levelNumber) || levelNumber === 1) {
            this.activeLevelNumber = levelNumber;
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
     * Renders challenge cards with SVG blueprint previews, difficulty pills,
     * best accuracy/score, stars, and unlock status for activeLevelNumber.
     */
    syncChallengesUI() {
        if (!this._challengeCardsList || !this.progress) {
            return;
        }

        const levelCfg = LEVELS_REGISTRY[this.activeLevelNumber] ?? LEVELS_REGISTRY[1];
        const list = getBlueprintsForLevel(this.activeLevelNumber);
        const summary = this.progress.getLevelSummary(this.activeLevelNumber);
        const level2Unlocked = this.progress.isLevelUnlocked(2);
        const level3Unlocked = this.progress.isLevelUnlocked(3);
        const level4Unlocked = this.progress.isLevelUnlocked(4);
        const level5Unlocked = this.progress.isLevelUnlocked(5);

        if (this._challengesEyebrow) {
            this._challengesEyebrow.textContent = `${levelCfg.name} · ${levelCfg.difficulty}`;
        }
        if (this._tabLevel1) {
            this._tabLevel1.classList.toggle('is-active', this.activeLevelNumber === 1);
        }
        if (this._tabLevel2) {
            this._tabLevel2.disabled = !level2Unlocked;
            this._tabLevel2.classList.toggle('is-active', this.activeLevelNumber === 2);
            this._tabLevel2.textContent = level2Unlocked
                ? 'Level 2 · Rising Chamber'
                : 'Level 2 (Locked)';
        }
        if (this._tabLevel3) {
            this._tabLevel3.disabled = !level3Unlocked;
            this._tabLevel3.classList.toggle('is-active', this.activeLevelNumber === 3);
            this._tabLevel3.textContent = level3Unlocked
                ? 'Level 3 · Coilworks'
                : 'Level 3 (Locked)';
        }
        if (this._tabLevel4) {
            this._tabLevel4.disabled = !level4Unlocked;
            this._tabLevel4.classList.toggle('is-active', this.activeLevelNumber === 4);
            this._tabLevel4.textContent = level4Unlocked
                ? 'Level 4 · Flooded Orrery'
                : 'Level 4 (Locked)';
        }
        if (this._tabLevel5) {
            this._tabLevel5.disabled = !level5Unlocked;
            this._tabLevel5.classList.toggle('is-active', this.activeLevelNumber === 5);
            this._tabLevel5.textContent = level5Unlocked
                ? 'Level 5 · Grand Horology'
                : 'Level 5 (Locked)';
        }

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

        list.forEach((bp, idx) => {
            const rec = this.progress.getChallengeProgress(bp.id);

            const card = document.createElement('article');
            card.className = 'challenge-card';
            if (rec.completed) card.classList.add('is-completed');
            if (!rec.unlocked) card.classList.add('is-locked');
            card.dataset.challengeId = bp.id;

            const previewWrap = document.createElement('div');
            previewWrap.className = 'challenge-preview';
            const svg = document.createElementNS(svgNs, 'svg');
            svg.setAttribute('viewBox', '0 0 52 52');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS(svgNs, 'path');
            path.setAttribute('d', buildBlueprintPreviewPath(bp, 52));
            svg.appendChild(path);
            previewWrap.appendChild(svg);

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
            btn.id = `btn-challenge-${this.activeLevelNumber}-${bp.challengeNumber}`;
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
     * Displays saved Level 1 and Level 2 unlock/progress summaries on Level Select.
     */
    syncProgressUI() {
        if (!this.progress) {
            return;
        }

        const l1 = this.progress.getLevelSummary(1);
        if (this._level1ProgressSummary) {
            if (l1.completedCount > 0) {
                this._level1ProgressSummary.textContent =
                    `Completed: ${l1.completedCount}/${l1.totalChallenges} · Stars: ${l1.totalStars}/${l1.maxStars} · Score: ${l1.totalScore}`;
            } else {
                this._level1ProgressSummary.textContent =
                    'Trace five progressive blueprints in the pocketwatch gear chamber.';
            }
        }

        const l2 = this.progress.getLevelSummary(2);
        if (this._level2Card) {
            this._level2Card.classList.toggle('level-card-ready', l2.unlocked);
            this._level2Card.classList.toggle('level-card-locked', !l2.unlocked);
            this._level2Card.setAttribute('aria-disabled', String(!l2.unlocked));
        }
        if (this._level2PlayBtn) {
            this._level2PlayBtn.hidden = !l2.unlocked;
        }
        if (this._level2LockBadge) {
            this._level2LockBadge.hidden = l2.unlocked;
        }
        if (this._level2ProgressSummary) {
            if (!l2.unlocked) {
                this._level2ProgressSummary.textContent =
                    'Complete all 5 Level 1 challenges to unlock.';
            } else if (l2.completedCount > 0) {
                this._level2ProgressSummary.textContent =
                    `Completed: ${l2.completedCount}/${l2.totalChallenges} · Stars: ${l2.totalStars}/${l2.maxStars} · Score: ${l2.totalScore}`;
            } else {
                this._level2ProgressSummary.textContent =
                    'Operate the 3-node pantograph across 3 underground chamber blueprints.';
            }
        }

        const l3 = this.progress.getLevelSummary(3);
        if (this._level3Card) {
            this._level3Card.classList.toggle('level-card-ready', l3.unlocked);
            this._level3Card.classList.toggle('level-card-locked', !l3.unlocked);
            this._level3Card.setAttribute('aria-disabled', String(!l3.unlocked));
        }
        if (this._level3PlayBtn) {
            this._level3PlayBtn.hidden = !l3.unlocked;
        }
        if (this._level3LockBadge) {
            this._level3LockBadge.hidden = l3.unlocked;
        }
        if (this._level3ProgressSummary) {
            const level4Unlocked = this.progress.isLevelUnlocked(4);
            if (!l3.unlocked) {
                this._level3ProgressSummary.textContent =
                    'Complete all 3 Level 2 challenges to unlock.';
            } else if (l3.completedCount > 0) {
                const l4Note = level4Unlocked ? ' · Level 4 Unlocked!' : '';
                this._level3ProgressSummary.textContent =
                    `Completed: ${l3.completedCount}/${l3.totalChallenges} · Stars: ${l3.totalStars}/${l3.maxStars} · Score: ${l3.totalScore}${l4Note}`;
            } else {
                this._level3ProgressSummary.textContent =
                    'Operate the extended 4-node mechanism inside the Coilworks Labyrinth.';
            }
        }

        const l4 = this.progress.getLevelSummary(4);
        if (this._level4Card) {
            this._level4Card.classList.toggle('level-card-ready', l4.unlocked);
            this._level4Card.classList.toggle('level-card-locked', !l4.unlocked);
            this._level4Card.setAttribute('aria-disabled', String(!l4.unlocked));
        }
        if (this._level4PlayBtn) {
            this._level4PlayBtn.hidden = !l4.unlocked;
        }
        if (this._level4LockBadge) {
            this._level4LockBadge.hidden = l4.unlocked;
        }
        if (this._level4ProgressSummary) {
            const level5Unlocked = this.progress.isLevelUnlocked(5);
            if (!l4.unlocked) {
                this._level4ProgressSummary.textContent =
                    'Complete all 4 Level 3 challenges to unlock.';
            } else if (l4.completedCount > 0) {
                const l5Note = level5Unlocked ? ' · Level 5 Unlocked!' : '';
                this._level4ProgressSummary.textContent =
                    `Completed: ${l4.completedCount}/${l4.totalChallenges} · Stars: ${l4.totalStars}/${l4.maxStars} · Score: ${l4.totalScore}${l5Note}`;
            } else {
                this._level4ProgressSummary.textContent =
                    'Master the 5-node celestial mechanism across Flooded Orrery blueprints.';
            }
        }

        const l5 = this.progress.getLevelSummary(5);
        if (this._level5Card) {
            this._level5Card.classList.toggle('level-card-ready', l5.unlocked);
            this._level5Card.classList.toggle('level-card-locked', !l5.unlocked);
            this._level5Card.setAttribute('aria-disabled', String(!l5.unlocked));
        }
        if (this._level5PlayBtn) {
            this._level5PlayBtn.hidden = !l5.unlocked;
        }
        if (this._level5LockBadge) {
            this._level5LockBadge.hidden = l5.unlocked;
        }
        if (this._level5ProgressSummary) {
            if (!l5.unlocked) {
                this._level5ProgressSummary.textContent =
                    'Complete all 4 Level 4 challenges to unlock.';
            } else if (l5.completedCount > 0) {
                const masterPrefix = this.progress.isMasterOfTime() ? '★ MASTER OF TIME · ' : '';
                this._level5ProgressSummary.textContent =
                    `${masterPrefix}Completed: ${l5.completedCount}/${l5.totalChallenges} · Stars: ${l5.totalStars}/${l5.maxStars} · Score: ${l5.totalScore}`;
            } else {
                this._level5ProgressSummary.textContent =
                    'Operate the 6-node grand horology pantograph across 4 cathedral survival & Master of Time stages.';
            }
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
