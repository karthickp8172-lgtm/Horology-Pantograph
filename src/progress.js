import {
    BLUEPRINT_LIBRARY,
    getBlueprintsForLevel,
    LEVEL_2_BLUEPRINTS,
    LEVEL_3_BLUEPRINTS,
} from './blueprint.js';
import { PROGRESS_CONFIG } from './config.js';

const ALL_CHALLENGES = [
    ...BLUEPRINT_LIBRARY,
    ...LEVEL_2_BLUEPRINTS,
    ...LEVEL_3_BLUEPRINTS,
];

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
 * Persists multi-level unlock status and per-challenge completions,
 * best scores, best accuracy, and earned gear stars in localStorage.
 */
export class ProgressManager {
    constructor() {
        /** @type {Record<string, { unlocked: boolean, completed: boolean, bestAccuracy: number, bestScore: number, bestStars: number, bestTimeSeconds: number | null }>} */
        this._challenges = {};
        /** @type {Record<number, boolean>} */
        this._unlockedLevels = { 1: true, 2: false };
        this._initDefaults();
        this.load();
    }

    _initDefaults() {
        this._unlockedLevels = { 1: true, 2: false, 3: false };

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

        [...LEVEL_2_BLUEPRINTS, ...LEVEL_3_BLUEPRINTS].forEach((bp) => {
            this._challenges[bp.id] = {
                unlocked: false,
                completed: false,
                bestAccuracy: 0,
                bestScore: 0,
                bestStars: 0,
                bestTimeSeconds: null,
            };
        });
    }

    /**
     * @param {number} levelNumber
     * @returns {boolean}
     */
    isLevelUnlocked(levelNumber) {
        if (levelNumber === 1) {
            return true;
        }
        return Boolean(this._unlockedLevels[levelNumber]);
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
     * Returns aggregate progress summary for a given level (1 or 2).
     * @param {number} [levelNumber=1]
     */
    getLevelSummary(levelNumber = 1) {
        const list = getBlueprintsForLevel(levelNumber);
        let completedCount = 0;
        let unlockedCount = 0;
        let totalStars = 0;
        let totalScore = 0;
        let bestAccuracy = 0;

        for (const bp of list) {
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
            levelNumber,
            unlocked: this.isLevelUnlocked(levelNumber),
            completedCount,
            unlockedCount,
            totalChallenges: list.length,
            totalStars,
            maxStars: list.length * 3,
            totalScore,
            bestAccuracy,
            allCompleted: list.length > 0 && completedCount === list.length,
        };
    }

    /**
     * Compatibility summary for Level 1 card display.
     */
    getLevelProgress(levelNumber = 1) {
        const summary = this.getLevelSummary(levelNumber);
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
     * unlocks the next sequential challenge, and unlocks Level 2 when Level 1 finishes.
     *
     * @param {{
     *   levelNumber?: number,
     *   challengeIndex: number,
     *   accuracyPercent: number,
     *   score: number,
     *   stars: number,
     *   elapsedSeconds: number,
     * }} result
     * @returns {{ record: object, unlockedNextIndex: number | null, unlockedLevel2: boolean, levelAllCompleted: boolean }}
     */
    recordChallengeCompletion({
        levelNumber = 1,
        challengeIndex,
        accuracyPercent,
        score,
        stars,
        elapsedSeconds,
    }) {
        const list = getBlueprintsForLevel(levelNumber);
        const bp = list[challengeIndex] ?? list[0];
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
        const nextBp = list[challengeIndex + 1];
        if (nextBp) {
            const nextEntry = this._challenges[nextBp.id];
            if (nextEntry && !nextEntry.unlocked) {
                nextEntry.unlocked = true;
                unlockedNextIndex = challengeIndex + 1;
            }
        }

        const levelSummary = this.getLevelSummary(levelNumber);
        let unlockedNextLevelNumber = null;

        // Unlock Level 2 when Level 1 finishes; unlock Level 3 when Level 2 finishes.
        if (levelNumber === 1 && levelSummary.allCompleted && !this._unlockedLevels[2]) {
            this._unlockedLevels[2] = true;
            const firstL2 = LEVEL_2_BLUEPRINTS[0];
            if (firstL2 && this._challenges[firstL2.id]) {
                this._challenges[firstL2.id].unlocked = true;
            }
            unlockedNextLevelNumber = 2;
        } else if (levelNumber === 2 && levelSummary.allCompleted && !this._unlockedLevels[3]) {
            this._unlockedLevels[3] = true;
            const firstL3 = LEVEL_3_BLUEPRINTS[0];
            if (firstL3 && this._challenges[firstL3.id]) {
                this._challenges[firstL3.id].unlocked = true;
            }
            unlockedNextLevelNumber = 3;
        }

        this.save();
        return {
            record: this.getChallengeProgress(bp.id),
            unlockedNextIndex,
            unlockedLevel2: unlockedNextLevelNumber === 2,
            unlockedNextLevelNumber,
            levelAllCompleted: levelSummary.allCompleted,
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

            if (parsed.unlockedLevels && typeof parsed.unlockedLevels === 'object') {
                this._unlockedLevels[2] = Boolean(parsed.unlockedLevels[2]);
                this._unlockedLevels[3] = Boolean(parsed.unlockedLevels[3]);
            }

            ALL_CHALLENGES.forEach((bp) => {
                const saved = sourceMap[bp.id];
                if (saved && typeof saved === 'object') {
                    const isL1First = bp.id === BLUEPRINT_LIBRARY[0].id;
                    this._challenges[bp.id] = {
                        unlocked: isL1First ? true : Boolean(saved.unlocked),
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

            // Reconcile sequential level unlocks when prior challenges are already completed.
            if (this.getLevelSummary(1).allCompleted) {
                this._unlockedLevels[2] = true;
            }
            if (this._unlockedLevels[2] && LEVEL_2_BLUEPRINTS[0]) {
                this._challenges[LEVEL_2_BLUEPRINTS[0].id].unlocked = true;
            }
            if (this.getLevelSummary(2).allCompleted) {
                this._unlockedLevels[3] = true;
            }
            if (this._unlockedLevels[3] && LEVEL_3_BLUEPRINTS[0]) {
                this._challenges[LEVEL_3_BLUEPRINTS[0].id].unlocked = true;
            }
        } catch {
            // Keep clean defaults if storage is unavailable or invalid.
        }
    }

    save() {
        try {
            window.localStorage.setItem(
                PROGRESS_CONFIG.storageKey,
                JSON.stringify({
                    unlockedLevels: this._unlockedLevels,
                    challenges: this._challenges,
                })
            );
        } catch {
            // Ignore storage errors gracefully.
        }
    }
}
