export const MenuScreen = Object.freeze({
    MAIN: 'MAIN',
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
                    this.onPlay();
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
        }
    }

    /**
     * Displays saved Level 1 completion & best accuracy on the Level Select card.
     */
    syncProgressUI() {
        if (!this._level1ProgressSummary || !this.progress) {
            return;
        }
        const record = this.progress.getLevelProgress();
        if (record.completed) {
            const gears = '★'.repeat(record.bestStars) + '☆'.repeat(3 - record.bestStars);
            this._level1ProgressSummary.textContent =
                `Completed · Best Accuracy: ${record.bestAccuracy}% · Gears: ${gears}`;
        } else {
            this._level1ProgressSummary.textContent =
                'Trace the escapement crest in the pocketwatch gear chamber.';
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
