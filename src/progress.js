import { LEVEL_1_CONFIG, PROGRESS_CONFIG } from './config.js';

/**
 * Computes mechanical gear stars (1–3) for a completed Level 1 attempt.
 * @param {number} accuracyPercent
 * @returns {number}
 */
export function calculateGearStars(accuracyPercent) {
    const { oneStar, twoStars, threeStars } = LEVEL_1_CONFIG.starThresholds;
    if (accuracyPercent >= threeStars) {
        return 3;
    }
    if (accuracyPercent >= twoStars) {
        return 2;
    }
    if (accuracyPercent >= oneStar) {
        return 1;
    }
    return 0;
}

/**
 * Persists level completion, best accuracy, and best gear stars in localStorage.
 * Restarts never overwrite saved best records.
 */
export class ProgressManager {
    constructor() {
        this._records = {
            [LEVEL_1_CONFIG.id]: {
                completed: false,
                bestAccuracy: 0,
                bestStars: 0,
                bestTimeSeconds: null,
            },
        };
        this.load();
    }

    /**
     * @param {string} [levelId]
     * @returns {{ completed: boolean, bestAccuracy: number, bestStars: number, bestTimeSeconds: number | null }}
     */
    getLevelProgress(levelId = LEVEL_1_CONFIG.id) {
        const entry = this._records[levelId];
        if (!entry) {
            return {
                completed: false,
                bestAccuracy: 0,
                bestStars: 0,
                bestTimeSeconds: null,
            };
        }
        return { ...entry };
    }

    /**
     * Records a successful level completion, preserving higher prior bests.
     * @param {{ levelId?: string, accuracyPercent: number, stars: number, elapsedSeconds: number }} result
     */
    recordCompletion({
        levelId = LEVEL_1_CONFIG.id,
        accuracyPercent,
        stars,
        elapsedSeconds,
    }) {
        const current = this.getLevelProgress(levelId);
        const safeAcc = Math.max(0, Math.min(100, Math.round(accuracyPercent)));
        const safeStars = Math.max(0, Math.min(3, Math.round(stars)));
        const safeTime = Math.max(0, Math.round(elapsedSeconds * 10) / 10);

        const nextTime =
            current.bestTimeSeconds === null
                ? safeTime
                : Math.min(current.bestTimeSeconds, safeTime);

        this._records[levelId] = {
            completed: true,
            bestAccuracy: Math.max(current.bestAccuracy, safeAcc),
            bestStars: Math.max(current.bestStars, safeStars),
            bestTimeSeconds: nextTime,
        };

        this.save();
        return this.getLevelProgress(levelId);
    }

    load() {
        try {
            const raw = window.localStorage.getItem(PROGRESS_CONFIG.storageKey);
            if (!raw) {
                return;
            }
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') {
                return;
            }

            const l1 = parsed[LEVEL_1_CONFIG.id];
            if (l1 && typeof l1 === 'object') {
                this._records[LEVEL_1_CONFIG.id] = {
                    completed: Boolean(l1.completed),
                    bestAccuracy: Number.isFinite(Number(l1.bestAccuracy))
                        ? Math.max(0, Math.min(100, Math.round(Number(l1.bestAccuracy))))
                        : 0,
                    bestStars: Number.isFinite(Number(l1.bestStars))
                        ? Math.max(0, Math.min(3, Math.round(Number(l1.bestStars))))
                        : 0,
                    bestTimeSeconds:
                        l1.bestTimeSeconds !== null && Number.isFinite(Number(l1.bestTimeSeconds))
                            ? Math.max(0, Number(l1.bestTimeSeconds))
                            : null,
                };
            }
        } catch {
            // Keep clean default progress if storage is unavailable or invalid.
        }
    }

    save() {
        try {
            window.localStorage.setItem(
                PROGRESS_CONFIG.storageKey,
                JSON.stringify(this._records)
            );
        } catch {
            // Ignore storage errors gracefully.
        }
    }
}
