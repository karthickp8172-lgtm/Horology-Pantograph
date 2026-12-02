import { SETTINGS_CONFIG } from './config.js';

/**
 * Clamps a numeric setting value into the integer percentage range [0, 100].
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
function clampPercent(value, fallback) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        return fallback;
    }
    return Math.max(0, Math.min(100, Math.round(parsed)));
}

/**
 * Persists user settings (music volume, SFX volume, fullscreen preference)
 * in localStorage and synchronizes browser fullscreen state.
 */
export class SettingsManager {
    /**
     * @param {HTMLElement | null} [fullscreenTarget]
     */
    constructor(fullscreenTarget = null) {
        this._fullscreenTarget = fullscreenTarget ?? document.documentElement;
        this._values = { ...SETTINGS_CONFIG.defaults };
        /** @type {Set<(values: { musicVolume: number, sfxVolume: number, fullscreen: boolean }) => void>} */
        this._listeners = new Set();

        this._onFullscreenChange = this._handleFullscreenChange.bind(this);
        document.addEventListener('fullscreenchange', this._onFullscreenChange);

        this.load();
        this._syncFullscreenFromDocument();
    }

    /**
     * @returns {{ musicVolume: number, sfxVolume: number, fullscreen: boolean }}
     */
    get() {
        return { ...this._values };
    }

    /**
     * Subscribe to settings updates.
     * @param {(values: { musicVolume: number, sfxVolume: number, fullscreen: boolean }) => void} listener
     * @returns {() => void}
     */
    onChange(listener) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    load() {
        try {
            const raw = window.localStorage.getItem(SETTINGS_CONFIG.storageKey);
            if (!raw) {
                return;
            }
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                this._values.musicVolume = clampPercent(
                    parsed.musicVolume,
                    SETTINGS_CONFIG.defaults.musicVolume
                );
                this._values.sfxVolume = clampPercent(
                    parsed.sfxVolume,
                    SETTINGS_CONFIG.defaults.sfxVolume
                );
                if (typeof parsed.fullscreen === 'boolean') {
                    this._values.fullscreen = parsed.fullscreen;
                }
            }
        } catch {
            // Keep default settings if localStorage is unavailable or malformed.
        }
    }

    save() {
        try {
            window.localStorage.setItem(
                SETTINGS_CONFIG.storageKey,
                JSON.stringify(this._values)
            );
        } catch {
            // Ignore storage quota/privacy errors gracefully.
        }
    }

    /**
     * @param {number} volume
     */
    setMusicVolume(volume) {
        const clamped = clampPercent(volume, this._values.musicVolume);
        if (clamped === this._values.musicVolume) {
            return;
        }
        this._values.musicVolume = clamped;
        this.save();
        this._emit();
    }

    /**
     * @param {number} volume
     */
    setSfxVolume(volume) {
        const clamped = clampPercent(volume, this._values.sfxVolume);
        if (clamped === this._values.sfxVolume) {
            return;
        }
        this._values.sfxVolume = clamped;
        this.save();
        this._emit();
    }

    /**
     * Toggles browser fullscreen mode on the game stage container.
     * @returns {Promise<{ active: boolean, supported: boolean }>}
     */
    async toggleFullscreen() {
        const supported = Boolean(
            document.fullscreenEnabled &&
                this._fullscreenTarget &&
                typeof this._fullscreenTarget.requestFullscreen === 'function'
        );

        if (!supported) {
            this._values.fullscreen = false;
            this.save();
            this._emit();
            return { active: false, supported: false };
        }

        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else {
                await this._fullscreenTarget.requestFullscreen();
            }
            this._syncFullscreenFromDocument();
            this.save();
            this._emit();
            return { active: this._values.fullscreen, supported: true };
        } catch {
            this._syncFullscreenFromDocument();
            this._emit();
            return { active: this._values.fullscreen, supported: false };
        }
    }

    _syncFullscreenFromDocument() {
        if (typeof document.fullscreenElement !== 'undefined') {
            this._values.fullscreen = Boolean(document.fullscreenElement);
        }
    }

    _handleFullscreenChange() {
        this._syncFullscreenFromDocument();
        this.save();
        this._emit();
    }

    _emit() {
        const snapshot = this.get();
        for (const listener of this._listeners) {
            listener(snapshot);
        }
    }

    destroy() {
        document.removeEventListener('fullscreenchange', this._onFullscreenChange);
        this._listeners.clear();
    }
}

/**
 * Zero-dependency Web Audio API brass click synthesizer for UI interactions.
 * Respects mute state and SFX volume without requiring external audio assets.
 */
export class SoundFeedback {
    constructor() {
        /** @type {AudioContext | null} */
        this._audioCtx = null;
        /** @type {Set<number>} */
        this._timers = new Set();
        this._destroyed = false;
    }

    _scheduleTimeout(fn, delayMs) {
        if (this._destroyed) {
            return;
        }
        const id = window.setTimeout(() => {
            this._timers.delete(id);
            if (!this._destroyed) {
                fn();
            }
        }, delayMs);
        this._timers.add(id);
    }

    /**
     * Plays a subtle mechanical horology click if audio is enabled.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playClick({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 1180, freqEnd: 420, duration: 0.04, gainPeak: 0.08 });
    }

    /**
     * Plays a resonant chamber warning chime before water rises.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playWaterWarning({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'sine', freqStart: 390, freqEnd: 260, duration: 0.24, gainPeak: 0.1 });
    }

    /**
     * Plays an urgent double-pulse tide alarm before major Level 5 water surges.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playWaterSurgeAlert({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'sine', freqStart: 440, freqEnd: 295, duration: 0.18, gainPeak: 0.11 });
        this._scheduleTimeout(() => {
            this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 510, freqEnd: 320, duration: 0.22, gainPeak: 0.095 });
        }, 145);
    }

    /**
     * Plays an ascending mechanical tension tone when survival difficulty escalates.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playDifficultyEscalation({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 480, freqEnd: 760, duration: 0.16, gainPeak: 0.08 });
    }

    /**
     * Plays a liquid splash shimmer when floodwater rises over controls.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playWaterSplash({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'sine', freqStart: 280, freqEnd: 620, duration: 0.16, gainPeak: 0.08 });
    }

    /**
     * Plays a metallic spring-tension alert before a mainspring coil surges.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playCoilWarning({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'sawtooth', freqStart: 740, freqEnd: 920, duration: 0.12, gainPeak: 0.055 });
    }

    /**
     * Plays a mechanical escapement warning pulse before a Level 3 clockwork obstacle engages.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playObstacleWarning({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 520, freqEnd: 690, duration: 0.14, gainPeak: 0.07 });
    }

    /**
     * Plays a mechanical impact clank when a coil hits the pantograph.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playCollision({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'square', freqStart: 220, freqEnd: 75, duration: 0.22, gainPeak: 0.12 });
    }

    /**
     * Plays an ascending horological lock-in chime when completing a Finale blueprint section.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playSectionComplete({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 587, freqEnd: 880, duration: 0.18, gainPeak: 0.09 });
    }

    /**
     * Plays a resonant brass arpeggio fanfare when conquering a chamber Finale.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playFinaleVictory({ muted, sfxVolume }) {
        this._playTone({ muted, sfxVolume, type: 'triangle', freqStart: 523, freqEnd: 784, duration: 0.28, gainPeak: 0.1 });
        this._scheduleTimeout(() => {
            this._playTone({ muted, sfxVolume, type: 'sine', freqStart: 784, freqEnd: 1046, duration: 0.34, gainPeak: 0.09 });
        }, 120);
    }

    /**
     * Plays the Grand Horology Master of Time harmonic brass fanfare upon winning the Final Challenge.
     * @param {{ muted: boolean, sfxVolume: number }} options
     */
    playMasterOfTimeFanfare({ muted, sfxVolume }) {
        const notes = [
            { delay: 0, type: 'triangle', f0: 523.25, f1: 523.25, dur: 0.26, gain: 0.1 },
            { delay: 140, type: 'triangle', f0: 659.25, f1: 659.25, dur: 0.26, gain: 0.1 },
            { delay: 280, type: 'triangle', f0: 783.99, f1: 783.99, dur: 0.3, gain: 0.105 },
            { delay: 430, type: 'sine', f0: 1046.5, f1: 1046.5, dur: 0.65, gain: 0.12 },
            { delay: 430, type: 'triangle', f0: 523.25, f1: 523.25, dur: 0.65, gain: 0.075 },
        ];
        for (const n of notes) {
            this._scheduleTimeout(() => {
                this._playTone({
                    muted,
                    sfxVolume,
                    type: n.type,
                    freqStart: n.f0,
                    freqEnd: n.f1,
                    duration: n.dur,
                    gainPeak: n.gain,
                });
            }, n.delay);
        }
    }

    /**
     * @param {{ muted: boolean, sfxVolume: number, type: OscillatorType, freqStart: number, freqEnd: number, duration: number, gainPeak: number }} cfg
     */
    _playTone({ muted, sfxVolume, type, freqStart, freqEnd, duration, gainPeak }) {
        if (this._destroyed || muted || sfxVolume <= 0) {
            return;
        }

        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                return;
            }
            if (!this._audioCtx) {
                this._audioCtx = new AudioCtx();
            }
            if (this._audioCtx.state === 'suspended') {
                void this._audioCtx.resume().catch(() => {});
            }

            const now = this._audioCtx.currentTime;
            const osc = this._audioCtx.createOscillator();
            const gain = this._audioCtx.createGain();
            const level = Math.max(0.001, Math.min(1, sfxVolume / 100)) * gainPeak;

            osc.type = type;
            osc.frequency.setValueAtTime(freqStart, now);
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

            gain.gain.setValueAtTime(level, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.01);

            osc.connect(gain);
            gain.connect(this._audioCtx.destination);
            osc.onended = () => {
                try {
                    osc.disconnect();
                    gain.disconnect();
                } catch {
                    // Safe ignore on already-closed context.
                }
            };
            osc.start(now);
            osc.stop(now + duration + 0.015);
        } catch {
            // Audio playback is optional and should never block gameplay.
        }
    }

    destroy() {
        this._destroyed = true;
        for (const id of this._timers) {
            window.clearTimeout(id);
        }
        this._timers.clear();
        if (this._audioCtx && typeof this._audioCtx.close === 'function') {
            void this._audioCtx.close().catch(() => {});
            this._audioCtx = null;
        }
    }
}
