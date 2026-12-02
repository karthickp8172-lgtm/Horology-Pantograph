import {
    BLUEPRINT_LIBRARY,
    getBlueprintsForLevel,
    LEVEL_2_BLUEPRINTS,
    LEVEL_3_BLUEPRINTS,
    LEVEL_4_BLUEPRINTS,
    LEVEL_5_BLUEPRINTS,
} from './blueprint.js';
import { PROGRESS_CONFIG } from './config.js';

const ALL_CHALLENGES = [
    ...BLUEPRINT_LIBRARY,
    ...LEVEL_2_BLUEPRINTS,
    ...LEVEL_3_BLUEPRINTS,
    ...LEVEL_4_BLUEPRINTS,
    ...LEVEL_5_BLUEPRINTS,
];

/**
 * Computes mechanical gear stars (1–3) using consistent Phase 11 thresholds:
 * - 1 star: challenge completed (accuracy >= requiredAccuracy)
 * - 2 stars: at least 90% accuracy
 * - 3 stars: at least 97% accuracy AND completed within target par time
 * @param {number} accuracyPercent
 * @param {number} [requiredAccuracy=80]
 * @param {number} [elapsedSeconds=Infinity]
 * @param {number} [parTimeSeconds=Infinity]
 * @returns {number}
 */
export function calculateGearStars(
    accuracyPercent,
    requiredAccuracy = 80,
    elapsedSeconds = Infinity,
    parTimeSeconds = Infinity
) {
    if (accuracyPercent < requiredAccuracy) {
        return 0;
    }
    const withinParTime = elapsedSeconds <= parTimeSeconds;
    if (accuracyPercent >= 97 && withinParTime) {
        return 3;
    }
    if (accuracyPercent >= 90) {
        return 2;
    }
    return 1;
}

export function normalizeBonusObjectives(raw = {}) {
    return {
        accuracyTarget: Boolean(raw.accuracyTarget),
        limitedCorrections: Boolean(raw.limitedCorrections),
        withinParTime: Boolean(raw.withinParTime),
        noHazardHits: Boolean(raw.noHazardHits),
        highAccuracy95: Boolean(raw.highAccuracy95),
        noControlNodeLoss: Boolean(raw.noControlNodeLoss),
    };
}

/**
 * Evaluates mandatory and optional precision performance objectives for a challenge.
 * @param {{
 *   accuracyPercent: number,
 *   requiredAccuracy: number,
 *   correctionCount: number,
 *   maxCorrections: number,
 *   elapsedSeconds: number,
 *   parTimeSeconds: number,
 *   hazardHits?: number,
 *   lostControlNodeAccess?: boolean,
 * }} metrics
 */
export function evaluatePerformanceObjectives({
    accuracyPercent,
    requiredAccuracy,
    correctionCount = 0,
    maxCorrections = 3,
    elapsedSeconds,
    parTimeSeconds,
    hazardHits = 0,
    lostControlNodeAccess = false,
}) {
    const accuracyMinTarget = Math.max(85, requiredAccuracy);
    return {
        accuracyMet: accuracyPercent >= requiredAccuracy,
        accuracyBonusMet: accuracyPercent >= accuracyMinTarget,
        limitedCorrectionsMet: correctionCount <= maxCorrections,
        withinParTimeMet: elapsedSeconds <= parTimeSeconds,
        noHazardHitsMet: hazardHits === 0,
        highAccuracy95Met: accuracyPercent >= 95,
        noControlNodeLossMet: !lostControlNodeAccess,
    };
}

/**
 * Consistent 5-component scoring formula combining completion base, accuracy,
 * endpoint precision, target time speed, and limited tracing corrections.
 * @param {{
 *   accuracyPercent: number,
 *   requiredAccuracy: number,
 *   elapsedSeconds: number,
 *   parTimeSeconds: number,
 *   offTrackPoints: number,
 *   endpointAccuracyPercent?: number,
 *   correctionCount?: number,
 *   maxCorrections?: number,
 *   completed?: boolean,
 * }} metrics
 * @returns {{
 *   baseScore: number,
 *   accuracyBonus: number,
 *   endpointBonus: number,
 *   timeBonus: number,
 *   correctionBonus: number,
 *   accuracyScore: number,
 *   precisionBonus: number,
 *   totalScore: number,
 * }}
 */
export function calculateChallengeScore({
    accuracyPercent,
    requiredAccuracy,
    elapsedSeconds,
    parTimeSeconds,
    offTrackPoints,
    endpointAccuracyPercent = 0,
    correctionCount = 0,
    maxCorrections = 3,
    survivalBonus = 0,
    completed = true,
}) {
    const baseScore = completed ? 250 : 0;
    const accuracyBonus = Math.max(
        0,
        Math.round(accuracyPercent * 10 + Math.max(0, accuracyPercent - requiredAccuracy) * 20)
    );
    const clampedEp = Math.max(0, Math.min(100, endpointAccuracyPercent));
    const endpointBonus = Math.round((clampedEp / 100) * 200);
    const timeBonus = Math.min(
        350,
        Math.max(0, Math.round((parTimeSeconds - elapsedSeconds) * 8))
    );
    const cleanOffTrack = offTrackPoints === 0 ? 50 : 0;
    const correctionBonus =
        correctionCount <= maxCorrections
            ? Math.max(40, 200 - correctionCount * 45) + cleanOffTrack
            : cleanOffTrack;
    const safeSurvivalBonus = completed ? Math.max(0, Math.round(survivalBonus)) : 0;

    const totalScore =
        baseScore +
        accuracyBonus +
        endpointBonus +
        timeBonus +
        correctionBonus +
        safeSurvivalBonus;

    return {
        baseScore,
        accuracyBonus,
        endpointBonus,
        timeBonus,
        correctionBonus,
        survivalBonus: safeSurvivalBonus,
        accuracyScore: accuracyBonus,
        precisionBonus: endpointBonus + correctionBonus,
        totalScore,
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

    _defaultRecord(unlocked = false) {
        return {
            unlocked,
            completed: false,
            bestAccuracy: 0,
            bestScore: 0,
            bestStars: 0,
            bestTimeSeconds: null,
            bestCorrections: null,
            bestEndpointAccuracy: 0,
            bonusObjectives: normalizeBonusObjectives(),
        };
    }

    _initDefaults() {
        this._unlockedLevels = { 1: true, 2: false, 3: false, 4: false, 5: false };
        this._campaignCompleted = false;

        BLUEPRINT_LIBRARY.forEach((bp, idx) => {
            this._challenges[bp.id] = this._defaultRecord(idx === 0);
        });

        [...LEVEL_2_BLUEPRINTS, ...LEVEL_3_BLUEPRINTS, ...LEVEL_4_BLUEPRINTS, ...LEVEL_5_BLUEPRINTS].forEach((bp) => {
            this._challenges[bp.id] = this._defaultRecord(false);
        });
    }

    /**
     * Returns true when The Grand Horology – Master of Time finale has been completed.
     * @returns {boolean}
     */
    isMasterOfTime() {
        return Boolean(
            this._campaignCompleted || this.getChallengeProgress('level-5-ch-4').completed
        );
    }

    /**
     * Aggregates lifetime completion totals across all five levels.
     */
    getCampaignSummary() {
        let completedChallenges = 0;
        let totalChallenges = 0;
        let totalStars = 0;
        let maxStars = 0;
        let totalScore = 0;
        for (let lv = 1; lv <= 5; lv++) {
            const sum = this.getLevelSummary(lv);
            completedChallenges += sum.completedCount;
            totalChallenges += sum.totalChallenges;
            totalStars += sum.totalStars;
            maxStars += sum.maxStars;
            totalScore += sum.totalScore;
        }
        return {
            completedChallenges,
            totalChallenges,
            totalStars,
            maxStars,
            totalScore,
            masterOfTime: this.isMasterOfTime(),
        };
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
            return this._defaultRecord(false);
        }
        return {
            ...entry,
            bonusObjectives: normalizeBonusObjectives(entry.bonusObjectives),
        };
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
        correctionCount = 0,
        endpointAccuracyPercent = 0,
        objectives = null,
    }) {
        const list = getBlueprintsForLevel(levelNumber);
        const bp = list[challengeIndex] ?? list[0];
        const previousBest = this.getChallengeProgress(bp.id);

        const safeAcc = Math.max(0, Math.min(100, Math.round(accuracyPercent)));
        const safeScore = Math.max(0, Math.round(score));
        const safeStars = Math.max(0, Math.min(3, Math.round(stars)));
        const safeTime = Math.max(0, Math.round(elapsedSeconds * 10) / 10);
        const safeCorrections = Math.max(0, Math.round(correctionCount));
        const safeEndpointAcc = Math.max(0, Math.min(100, Math.round(endpointAccuracyPercent)));

        const nextTime =
            previousBest.bestTimeSeconds === null
                ? safeTime
                : Math.min(previousBest.bestTimeSeconds, safeTime);

        const nextCorrections =
            previousBest.bestCorrections === null || previousBest.bestCorrections === undefined
                ? safeCorrections
                : Math.min(previousBest.bestCorrections, safeCorrections);

        const prevBonuses = previousBest.bonusObjectives ?? {};
        const mergedBonuses = normalizeBonusObjectives({
            accuracyTarget: prevBonuses.accuracyTarget || objectives?.accuracyBonusMet || safeAcc >= 85,
            limitedCorrections: prevBonuses.limitedCorrections || objectives?.limitedCorrectionsMet,
            withinParTime: prevBonuses.withinParTime || objectives?.withinParTimeMet,
            noHazardHits: prevBonuses.noHazardHits || objectives?.noHazardHitsMet,
            highAccuracy95: prevBonuses.highAccuracy95 || objectives?.highAccuracy95Met || safeAcc >= 95,
            noControlNodeLoss: prevBonuses.noControlNodeLoss || objectives?.noControlNodeLossMet,
        });

        this._challenges[bp.id] = {
            unlocked: true,
            completed: true,
            bestAccuracy: Math.max(previousBest.bestAccuracy, safeAcc),
            bestScore: Math.max(previousBest.bestScore, safeScore),
            bestStars: Math.max(previousBest.bestStars, safeStars),
            bestTimeSeconds: nextTime,
            bestCorrections: nextCorrections,
            bestEndpointAccuracy: Math.max(previousBest.bestEndpointAccuracy ?? 0, safeEndpointAcc),
            bonusObjectives: mergedBonuses,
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

        // Unlock Level 2 when Level 1 finishes; Level 3 when Level 2 finishes; Level 4 after Level 3 Finale.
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
        } else if (levelNumber === 3 && levelSummary.allCompleted && !this._unlockedLevels[4]) {
            this._unlockedLevels[4] = true;
            const firstL4 = LEVEL_4_BLUEPRINTS[0];
            if (firstL4 && this._challenges[firstL4.id]) {
                this._challenges[firstL4.id].unlocked = true;
            }
            unlockedNextLevelNumber = 4;
        } else if (levelNumber === 4 && levelSummary.allCompleted && !this._unlockedLevels[5]) {
            this._unlockedLevels[5] = true;
            const firstL5 = LEVEL_5_BLUEPRINTS[0];
            if (firstL5 && this._challenges[firstL5.id]) {
                this._challenges[firstL5.id].unlocked = true;
            }
            unlockedNextLevelNumber = 5;
        }

        if (levelNumber === 5 && bp.id === 'level-5-ch-4') {
            this._campaignCompleted = true;
            // Unlock any remaining levels/challenges as Master of Time completion reward.
            for (let lv = 1; lv <= 5; lv++) {
                this._unlockedLevels[lv] = true;
                for (const item of getBlueprintsForLevel(lv)) {
                    if (this._challenges[item.id]) {
                        this._challenges[item.id].unlocked = true;
                    }
                }
            }
        }

        this.save();
        return {
            previousBest,
            record: this.getChallengeProgress(bp.id),
            unlockedNextIndex,
            unlockedLevel2: unlockedNextLevelNumber === 2,
            unlockedNextLevelNumber,
            levelAllCompleted: levelSummary.allCompleted,
            masterOfTime: this.isMasterOfTime(),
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
                this._unlockedLevels[4] = Boolean(parsed.unlockedLevels[4]);
                this._unlockedLevels[5] = Boolean(parsed.unlockedLevels[5]);
            }
            this._campaignCompleted = Boolean(parsed.campaignCompleted);

            ALL_CHALLENGES.forEach((bp) => {
                const saved = sourceMap[bp.id];
                if (saved && typeof saved === 'object') {
                    const isL1First = bp.id === BLUEPRINT_LIBRARY[0].id;
                    const savedBonuses =
                        saved.bonusObjectives && typeof saved.bonusObjectives === 'object'
                            ? saved.bonusObjectives
                            : {};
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
                        bestCorrections:
                            saved.bestCorrections !== null &&
                            saved.bestCorrections !== undefined &&
                            Number.isFinite(Number(saved.bestCorrections))
                                ? Math.max(0, Math.round(Number(saved.bestCorrections)))
                                : null,
                        bestEndpointAccuracy: Number.isFinite(Number(saved.bestEndpointAccuracy))
                            ? Math.max(0, Math.min(100, Math.round(Number(saved.bestEndpointAccuracy))))
                            : 0,
                        bonusObjectives: normalizeBonusObjectives(savedBonuses),
                    };
                }
            });

            // Reconcile sequential level and per-challenge unlocks across reloads & phase updates.
            for (let lv = 1; lv <= 5; lv++) {
                const lvList = getBlueprintsForLevel(lv);
                for (let idx = 0; idx < lvList.length - 1; idx++) {
                    if (this._challenges[lvList[idx].id]?.completed && this._challenges[lvList[idx + 1].id]) {
                        this._challenges[lvList[idx + 1].id].unlocked = true;
                    }
                }
            }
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
            if (this.getLevelSummary(3).allCompleted) {
                this._unlockedLevels[4] = true;
            }
            if (this._unlockedLevels[4] && LEVEL_4_BLUEPRINTS[0]) {
                this._challenges[LEVEL_4_BLUEPRINTS[0].id].unlocked = true;
            }
            if (this.getLevelSummary(4).allCompleted) {
                this._unlockedLevels[5] = true;
            }
            if (this._unlockedLevels[5] && LEVEL_5_BLUEPRINTS[0]) {
                this._challenges[LEVEL_5_BLUEPRINTS[0].id].unlocked = true;
            }
            if (this._challenges['level-5-ch-4']?.completed) {
                this._campaignCompleted = true;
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
                    campaignCompleted: this._campaignCompleted,
                    unlockedLevels: this._unlockedLevels,
                    challenges: this._challenges,
                })
            );
        } catch {
            // Ignore storage errors gracefully.
        }
    }
}
