import { BLUEPRINT_LIBRARY } from './blueprint.js';
import { PROGRESS_CONFIG } from './config.js';

/**
 * Computes mechanical gear stars (1–3) relative to a challenge's required accuracy.
 * @param {number} accuracyPercent
 * @param {number} [requiredAccuracy=80]
 * @returns {number}
 */
export function calculateGearStars(accuracyPercent, requiredAccuracy = 80) {
    if (accuracyPercent < requiredAccuracy) {
        return 0;
    }
    const threeStarThreshold = Math.min(95, requiredAccuracy + 8);
    const twoStarThreshold = requiredAccuracy + 4;

    if (accuracyPercent >= threeStarThreshold) {
        return 3;
    }
    if (accuracyPercent >= twoStarThreshold) {
        return 2;
    }
    return 1;
}

/**
 * Consistent scoring formula combining accuracy, completion speed, and precision.
 * @param {{
 *   accuracyPercent: number,
 *   requiredAccuracy: number,
 *   elapsedSeconds: number,
 *   parTimeSeconds: number,
 *   offTrackPoints: number,
 * }} metrics
 * @returns {{ accuracyScore: number, timeBonus: number, precisionBonus: number, totalScore: number }}
 */
export function calculateChallengeScore({
    accuracyPercent,
    requiredAccuracy,
    elapsedSeconds,
    parTimeSeconds,
    offTrackPoints,
}) {
    const accuracyScore = Math.max(0, Math.round(accuracyPercent * 10));
    const timeBonus = Math.min(
        400,
        Math.max(0, Math.round((parTimeSeconds - elapsedSeconds) * 8))
    );
    const marginBonus = Math.max(0, accuracyPercent - requiredAccuracy) * 25;
    const cleanBonus = offTrackPoints === 0 ? 150 : 0;
    const precisionBonus = Math.round(marginBonus + cleanBonus);

    return {
        accuracyScore,
        timeBonus,
        precisionBonus,
        totalScore: accuracyScore + timeBonus + precisionBonus,
    };
}

/**
 * Persists sequential Level 1 challenge unlocks, completions, best scores,
 * best accuracy, and earned gear stars in localStorage.
 */
export class ProgressManager {
    constructor() {
        /** @type {Record<string, { unlocked: boolean, completed: boolean, bestAccuracy: number, bestScore: number, bestStars: number, bestTimeSeconds: number | null }>} */
        this._challenges = {};
        this._initDefaults();
        this.load();
    }

    _initDefaults() {
        BLUEPRINT_LIBRARY.forEach((bp, idx) => {
            this._challenges[bp.id] = {
                unlocked: idx === 0,
                completed: false,
                bestAccuracy: 0,
                bestScore: 0,
                bestStars: 0,
                bestTimeSeconds: null,
            };
        });
    }

    /**
     * @param {string} challengeId
     * @returns {{ unlocked: boolean, completed: boolean, bestAccuracy: number, bestScore: number, bestStars: number, bestTimeSeconds: number | null }}
     */
    getChallengeProgress(challengeId) {
        const entry = this._challenges[challengeId];
        if (!entry) {
            return {
                unlocked: false,
                completed: false,
                bestAccuracy: 0,
                bestScore: 0,
                bestStars: 0,
                bestTimeSeconds: null,
            };
        }
        return { ...entry };
    }

    /**
     * Returns aggregate Level 1 progress summary across all five challenges.
     */
    getLevelSummary() {
        let completedCount = 0;
        let unlockedCount = 0;
        let totalStars = 0;
        let totalScore = 0;
        let bestAccuracy = 0;

        for (const bp of BLUEPRINT_LIBRARY) {
            const rec = this.getChallengeProgress(bp.id);
            if (rec.unlocked) unlockedCount++;
            if (rec.completed) completedCount++;
            totalStars += rec.bestStars;
            totalScore += rec.bestScore;
            if (rec.bestAccuracy > bestAccuracy) {
                bestAccuracy = rec.bestAccuracy;
            }
        }

        return {
            completedCount,
            unlockedCount,
            totalChallenges: BLUEPRINT_LIBRARY.length,
            totalStars,
            maxStars: BLUEPRINT_LIBRARY.length * 3,
            totalScore,
            bestAccuracy,
            allCompleted: completedCount === BLUEPRINT_LIBRARY.length,
        };
    }

    /**
     * Compatibility summary for Level 1 card display.
     */
    getLevelProgress() {
        const summary = this.getLevelSummary();
        return {
            completed: summary.completedCount > 0,
            bestAccuracy: summary.bestAccuracy,
            bestStars: summary.totalStars,
            completedCount: summary.completedCount,
            totalChallenges: summary.totalChallenges,
            totalScore: summary.totalScore,
        };
    }

    /**
     * Records a challenge completion, preserves higher prior bests,
     * and unlocks the next sequential challenge if not already unlocked.
     * @param {{
     *   challengeIndex: number,
     *   accuracyPercent: number,
     *   score: number,
     *   stars: number,
     *   elapsedSeconds: number,
     * }} result
     * @returns {{ record: object, unlockedNextIndex: number | null }}
     */
    recordChallengeCompletion({
        challengeIndex,
        accuracyPercent,
        score,
        stars,
        elapsedSeconds,
    }) {
        const bp = BLUEPRINT_LIBRARY[challengeIndex] ?? BLUEPRINT_LIBRARY[0];
        const current = this.getChallengeProgress(bp.id);

        const safeAcc = Math.max(0, Math.min(100, Math.round(accuracyPercent)));
        const safeScore = Math.max(0, Math.round(score));
        const safeStars = Math.max(0, Math.min(3, Math.round(stars)));
        const safeTime = Math.max(0, Math.round(elapsedSeconds * 10) / 10);

        const nextTime =
            current.bestTimeSeconds === null
                ? safeTime
                : Math.min(current.bestTimeSeconds, safeTime);

        this._challenges[bp.id] = {
            unlocked: true,
            completed: true,
            bestAccuracy: Math.max(current.bestAccuracy, safeAcc),
            bestScore: Math.max(current.bestScore, safeScore),
            bestStars: Math.max(current.bestStars, safeStars),
            bestTimeSeconds: nextTime,
        };

        let unlockedNextIndex = null;
        const nextBp = BLUEPRINT_LIBRARY[challengeIndex + 1];
        if (nextBp) {
            const nextEntry = this._challenges[nextBp.id];
            if (nextEntry && !nextEntry.unlocked) {
                nextEntry.unlocked = true;
                unlockedNextIndex = challengeIndex + 1;
            }
        }

        this.save();
        return {
            record: this.getChallengeProgress(bp.id),
            unlockedNextIndex,
        };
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

            const sourceMap =
                parsed.challenges && typeof parsed.challenges === 'object'
                    ? parsed.challenges
                    : parsed;

            BLUEPRINT_LIBRARY.forEach((bp, idx) => {
                const saved = sourceMap[bp.id];
                if (saved && typeof saved === 'object') {
                    this._challenges[bp.id] = {
                        unlocked: idx === 0 ? true : Boolean(saved.unlocked),
                        completed: Boolean(saved.completed),
                        bestAccuracy: Number.isFinite(Number(saved.bestAccuracy))
                            ? Math.max(0, Math.min(100, Math.round(Number(saved.bestAccuracy))))
                            : 0,
                        bestScore: Number.isFinite(Number(saved.bestScore))
                            ? Math.max(0, Math.round(Number(saved.bestScore)))
                            : 0,
                        bestStars: Number.isFinite(Number(saved.bestStars))
                            ? Math.max(0, Math.min(3, Math.round(Number(saved.bestStars))))
                            : 0,
                        bestTimeSeconds:
                            saved.bestTimeSeconds !== null &&
                            Number.isFinite(Number(saved.bestTimeSeconds))
                                ? Math.max(0, Number(saved.bestTimeSeconds))
                                : null,
                    };
                }
            });
        } catch {
            // Keep clean defaults if storage is unavailable or invalid.
        }
    }

    save() {
        try {
            window.localStorage.setItem(
                PROGRESS_CONFIG.storageKey,
                JSON.stringify({ challenges: this._challenges })
            );
        } catch {
            // Ignore storage errors gracefully.
        }
    }
}
