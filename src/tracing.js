import { BLUEPRINT_CONFIG } from './config.js';
import { createBlueprintInstance } from './blueprint.js';

/**
 * Computes minimum Euclidean distance from point P to line segment AB.
 * @param {{ x: number, y: number }} p
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @returns {number}
 */
export function pointToSegmentDistance(p, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = abx * abx + aby * aby;

    if (abLenSq < 1e-8) {
        return Math.hypot(p.x - a.x, p.y - a.y);
    }

    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / abLenSq));
    const projX = a.x + t * abx;
    const projY = a.y + t * aby;
    return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Computes minimum distance from point P to any segment in a segment array.
 * @param {{ x: number, y: number }} p
 * @param {Array<{ a: { x: number, y: number }, b: { x: number, y: number } }>} segments
 * @returns {number}
 */
export function distanceToSegments(p, segments) {
    let best = Infinity;
    for (let i = 0; i < segments.length; i++) {
        const d = pointToSegmentDistance(p, segments[i].a, segments[i].b);
        if (d < best) {
            best = d;
        }
    }
    return best;
}

/**
 * Manages user trace stroke recording, live progress/accuracy calculation,
 * missing-section and off-track detection, and completion evaluation.
 */
export class TracingEngine {
    /**
     * @param {{ blueprintIndex?: number }} [options]
     */
    constructor(options = {}) {
        this.levelNumber = options.levelNumber ?? 1;
        this.blueprintIndex = options.blueprintIndex ?? 0;
        this.blueprint = createBlueprintInstance(this.blueprintIndex, {
            levelNumber: this.levelNumber,
        });

        this.drawingActive = false;
        /** @type {Array<Array<{ x: number, y: number, precision: number, status: 'accurate' | 'near' | 'offtrack' }>>} */
        this.strokes = [];
        /** @type {Array<{ x: number, y: number, precision: number, status: 'accurate' | 'near' | 'offtrack' }> | null} */
        this._activeStroke = null;

        this.progressPercent = 0;
        this.accuracyPercent = 0;
        this.endpointAccuracyPercent = 0;
        this.coveredSamples = 0;
        this.totalSamples = this.blueprint.targetSamples.length;
        this.offTrackPoints = 0;
        this.excessiveDeviationCount = 0;
        this.excessiveDeviationActive = false;
        this._consecutiveOffTrack = 0;
        this.totalUserPoints = 0;
        this.clearCount = 0;
        this.correctionCount = 0;
        this.toleranceMultiplier = 1.0;
        this.missingSectionCount = 0;
        this.sectionsTotal = this.blueprint.targetPolylines.length;
        this.sectionsCompleted = 0;
        this.activeSectionIndex = 0;
        /** @type {Array<{ id: string, title: string, miniPolylines: Array<object>, targetPolylines: Array<object>, strokes: Array<Array<object>>, pointsCount: number, precisionSum: number, coveredSamples: number, totalSamples: number, offTrackPoints: number, excessiveDeviationCount: number, endpointsScoreSum: number, endpointsTotal: number }>} */
        this.completedSections = [];
        this.overallProgressPercent = 0;
        this.sectionProgressPercent = 0;
        this.sectionAccuracyPercent = 0;
        this._precisionSum = 0;
        this._accuracyPenalty = 0;

        /** @type {{ passed: boolean, reason: string, progressPercent: number, accuracyPercent: number, endpointAccuracyPercent: number, missingCount: number, missingSectionCount: number, offTrackCount: number, excessiveDeviationCount: number, correctionCount: number } | null} */
        this.lastEvaluation = null;
    }

    /**
     * Loads a blueprint template by index or ID and resets tracing state.
     * @param {number | string} idOrIndex
     * @param {number} [levelNumber=this.levelNumber]
     */
    loadBlueprint(idOrIndex, levelNumber = this.levelNumber) {
        this.levelNumber = levelNumber;
        if (typeof idOrIndex === 'number') {
            this.blueprintIndex = idOrIndex;
        }
        this.blueprint = createBlueprintInstance(idOrIndex, { levelNumber });
        this.totalSamples = this.blueprint.targetSamples.length;
        this.sectionsTotal = this.blueprint.targetPolylines.length;
        this.resetAttempt({ countAsCorrection: false, resetAllSections: true });
    }

    /**
     * Returns true when a multi-section blueprint (Finale) still has subsequent sections.
     * @returns {boolean}
     */
    hasMoreSections() {
        return (
            Array.isArray(this.blueprint.sections) &&
            this.activeSectionIndex + 1 < this.blueprint.sections.length
        );
    }

    /**
     * Returns active section descriptor for multi-section blueprints, or null.
     */
    getActiveSectionMeta() {
        if (!Array.isArray(this.blueprint.sections)) {
            return null;
        }
        return this.blueprint.sections[this.activeSectionIndex] ?? null;
    }

    /**
     * Sets configurable tolerance multiplier (clamped safely between 0.75 and 1.35).
     * @param {number} multiplier
     */
    setToleranceMultiplier(multiplier) {
        if (Number.isFinite(multiplier)) {
            this.toleranceMultiplier = Math.max(0.75, Math.min(1.35, multiplier));
        }
    }

    _getTolerances() {
        const baseTol = this.blueprint.toleranceRadius ?? BLUEPRINT_CONFIG.toleranceRadiusPx;
        const baseMax = this.blueprint.maxToleranceRadius ?? BLUEPRINT_CONFIG.maxToleranceRadiusPx;
        return {
            tol: baseTol * this.toleranceMultiplier,
            maxTol: Math.max(baseTol * this.toleranceMultiplier + 10, baseMax * this.toleranceMultiplier),
        };
    }

    /**
     * Clears recorded strokes on the active section (and optionally all Finale sections).
     * @param {{ countAsCorrection?: boolean, resetAllSections?: boolean }} [options]
     */
    resetAttempt(options = {}) {
        const { countAsCorrection = false, resetAllSections = !countAsCorrection } = options;
        if (countAsCorrection && this.totalUserPoints > 0) {
            this.clearCount += 1;
        } else if (!countAsCorrection) {
            this.clearCount = 0;
            this._accuracyPenalty = 0;
        }

        if (resetAllSections && Array.isArray(this.blueprint.sections)) {
            this.activeSectionIndex = 0;
            this.completedSections = [];
            this._applySectionGeometry(0);
        }

        this.drawingActive = false;
        this.strokes = [];
        this._activeStroke = null;
        this.sectionProgressPercent = 0;
        this.sectionAccuracyPercent = 0;
        this.coveredSamples = 0;
        this.offTrackPoints = 0;
        this.excessiveDeviationCount = 0;
        this.excessiveDeviationActive = false;
        this._consecutiveOffTrack = 0;
        this.totalUserPoints = 0;
        this._precisionSum = 0;
        this.lastEvaluation = null;

        for (const sample of this.blueprint.targetSamples) {
            sample.covered = false;
        }
        for (const ep of this.blueprint.targetEndpoints ?? []) {
            ep.hit = false;
            ep.minDist = Infinity;
        }
        this.totalSamples = this.blueprint.targetSamples.length;
        this.sectionsTotal = this.blueprint.targetPolylines.length;
        this._recomputeSectionMetrics();
        this._updateCorrectionCount();
        this._recomputePercentages();
    }

    _applySectionGeometry(sectionIndex) {
        const sections = this.blueprint.sections;
        if (!Array.isArray(sections) || !sections[sectionIndex]) {
            return;
        }
        const sec = sections[sectionIndex];
        this.blueprint.activeSectionIndex = sectionIndex;
        this.blueprint.miniPolylines = sec.miniPolylines;
        this.blueprint.targetPolylines = sec.targetPolylines;
        this.blueprint.targetSegments = sec.targetSegments;
        this.blueprint.targetSamples = sec.targetSamples;
        this.blueprint.targetEndpoints = sec.targetEndpoints;
        this.totalSamples = sec.targetSamples.length;
        this.sectionsTotal = sec.targetPolylines.length;
    }

    /**
     * Locks the finished active Finale section and activates the next connected section.
     * @returns {object | null} Newly activated section metadata, or null if none remain.
     */
    advanceToNextSection() {
        if (!this.hasMoreSections()) {
            return null;
        }
        const currentMeta = this.getActiveSectionMeta();
        const { tol } = this._getTolerances();
        const epTol = tol * (BLUEPRINT_CONFIG.endpointToleranceMultiplier ?? 1.25);
        const endpoints = this.blueprint.targetEndpoints ?? [];
        let epScoreSum = 0;
        for (const ep of endpoints) {
            if (ep.hit) {
                const tightness = Math.max(0, Math.min(1, 1 - (ep.minDist / Math.max(1, epTol)) * 0.35));
                epScoreSum += Math.max(0.7, tightness);
            }
        }

        this.completedSections.push({
            id: currentMeta?.id ?? `sec-${this.activeSectionIndex}`,
            title: currentMeta?.title ?? `Section ${this.activeSectionIndex + 1}`,
            miniPolylines: this.blueprint.miniPolylines,
            targetPolylines: this.blueprint.targetPolylines,
            strokes: this.strokes.map((s) => [...s]),
            pointsCount: this.totalUserPoints,
            precisionSum: this._precisionSum,
            coveredSamples: this.coveredSamples,
            totalSamples: this.totalSamples,
            offTrackPoints: this.offTrackPoints,
            excessiveDeviationCount: this.excessiveDeviationCount,
            endpointsScoreSum: epScoreSum,
            endpointsTotal: endpoints.length,
        });

        this.activeSectionIndex += 1;
        this._applySectionGeometry(this.activeSectionIndex);
        this.resetAttempt({ countAsCorrection: false, resetAllSections: false });
        return this.getActiveSectionMeta();
    }

    /**
     * Activates or pauses trace recording without clearing existing strokes.
     * @param {boolean} active
     * @param {{ x: number, y: number }} [currentOutput]
     * @returns {boolean} Current drawingActive state.
     */
    setDrawingActive(active, currentOutput = null) {
        const next = Boolean(active);
        if (next === this.drawingActive) {
            return this.drawingActive;
        }

        this.drawingActive = next;

        if (next) {
            const stroke = [];
            this._activeStroke = stroke;
            this.strokes.push(stroke);
            if (currentOutput) {
                this._appendPointToStroke(currentOutput);
            }
        } else {
            // Discard empty or single-point accidental strokes
            if (this._activeStroke && this._activeStroke.length < 2) {
                this._removeLastIncompleteStroke();
            }
            this._activeStroke = null;
        }

        return this.drawingActive;
    }

    /**
     * @param {{ x: number, y: number }} [currentOutput]
     * @returns {boolean}
     */
    toggleDrawing(currentOutput = null) {
        return this.setDrawingActive(!this.drawingActive, currentOutput);
    }

    /**
     * Records a new pantograph output point if drawing is active and movement
     * exceeds minimum sampling distance.
     * @param {{ x: number, y: number }} outputPoint
     * @returns {boolean} True if a point was recorded.
     */
    recordOutputPoint(outputPoint) {
        if (!this.drawingActive) {
            return false;
        }
        if (!this._activeStroke) {
            this._activeStroke = [];
            this.strokes.push(this._activeStroke);
        }

        const prev = this._activeStroke[this._activeStroke.length - 1];
        if (prev) {
            const moved = Math.hypot(outputPoint.x - prev.x, outputPoint.y - prev.y);
            if (moved < BLUEPRINT_CONFIG.minSampleRecordDistance) {
                return false;
            }
        }

        this._appendPointToStroke(outputPoint);
        return true;
    }

    /**
     * Evaluates current traced strokes against completion, missing sections, and accuracy thresholds.
     * @returns {{
     *   passed: boolean,
     *   reason: 'complete' | 'missing_sections' | 'low_accuracy' | 'no_trace',
     *   progressPercent: number,
     *   accuracyPercent: number,
     *   endpointAccuracyPercent: number,
     *   missingCount: number,
     *   missingSectionCount: number,
     *   offTrackCount: number,
     *   excessiveDeviationCount: number,
     *   correctionCount: number,
     * }}
     */
    evaluateAttempt() {
        this._recomputeSectionMetrics();
        this._updateCorrectionCount();
        this._recomputePercentages();
        const coverage = this.totalSamples > 0 ? this.coveredSamples / this.totalSamples : 0;
        const missingCount = Math.max(0, this.totalSamples - this.coveredSamples);
        const activeMeta = this.getActiveSectionMeta();
        const requiredAcc = activeMeta?.requiredAccuracy ?? this.blueprint.requiredAccuracy;
        const isLastSection = !this.hasMoreSections();
        const checkAcc = isLastSection ? this.accuracyPercent : this.sectionAccuracyPercent;

        let reason = 'complete';
        let passed = true;
        let evaluatedAccuracy = this.accuracyPercent;

        if (this.totalUserPoints < 2) {
            passed = false;
            reason = 'no_trace';
            evaluatedAccuracy = 0;
        } else if (coverage < BLUEPRINT_CONFIG.completionCoverageThreshold || this.hasSkippedSection) {
            passed = false;
            reason = 'missing_sections';
            // Do not award unearned full accuracy when blueprint sections remain incomplete.
            const completionRatio = Math.max(
                0,
                Math.min(1, coverage / Math.max(0.01, BLUEPRINT_CONFIG.completionCoverageThreshold))
            );
            evaluatedAccuracy = Math.round(checkAcc * completionRatio);
            this.accuracyPercent = evaluatedAccuracy;
        } else if (checkAcc < requiredAcc) {
            passed = false;
            reason = 'low_accuracy';
        }

        const totalOffTrack =
            this.completedSections.reduce((acc, s) => acc + s.offTrackPoints, 0) +
            this.offTrackPoints;

        this.lastEvaluation = {
            passed,
            reason,
            progressPercent: this.progressPercent,
            accuracyPercent: evaluatedAccuracy,
            sectionProgressPercent: this.sectionProgressPercent,
            sectionAccuracyPercent: this.sectionAccuracyPercent,
            endpointAccuracyPercent: this.endpointAccuracyPercent,
            missingCount,
            missingSectionCount: this.missingSectionCount,
            offTrackCount: totalOffTrack,
            excessiveDeviationCount: this.excessiveDeviationCount,
            correctionCount: this.correctionCount,
        };
        return this.lastEvaluation;
    }

    /**
     * Checks whether live tracing has satisfied active section or full completion conditions.
     * @returns {'PASS' | 'SECTION_COMPLETE' | 'FAIL_LOW_ACCURACY' | null}
     */
    checkProgressOutcome() {
        if (this.totalSamples === 0 || this.totalUserPoints < 2) {
            return null;
        }
        const coverage = this.coveredSamples / this.totalSamples;
        if (coverage < BLUEPRINT_CONFIG.completionCoverageThreshold || this.hasSkippedSection) {
            return null;
        }

        const activeMeta = this.getActiveSectionMeta();
        const requiredAcc = activeMeta?.requiredAccuracy ?? this.blueprint.requiredAccuracy;
        const accToCheck = this.hasMoreSections() ? this.sectionAccuracyPercent : this.accuracyPercent;

        if (accToCheck >= requiredAcc) {
            this.evaluateAttempt();
            return this.hasMoreSections() ? 'SECTION_COMPLETE' : 'PASS';
        }

        // Only fail automatically once the user pauses/stops drawing after finishing coverage.
        if (!this.drawingActive) {
            this.evaluateAttempt();
            return 'FAIL_LOW_ACCURACY';
        }

        return null;
    }

    /**
     * @param {{ x: number, y: number }} point
     */
    _appendPointToStroke(point) {
        const dist = distanceToSegments(point, this.blueprint.targetSegments);
        const { tol, maxTol } = this._getTolerances();

        let precision = 0;
        let status = 'offtrack';

        if (dist <= tol) {
            precision = 1;
            status = 'accurate';
            this._consecutiveOffTrack = 0;
            this.excessiveDeviationActive = false;
        } else if (dist <= maxTol) {
            precision = Math.max(0, 1 - (dist - tol) / (maxTol - tol));
            status = 'near';
            this._consecutiveOffTrack = 0;
            this.excessiveDeviationActive = false;
        } else {
            this.offTrackPoints++;
            this._consecutiveOffTrack++;
            this.excessiveDeviationCount++;
            this.excessiveDeviationActive = this._consecutiveOffTrack >= 2 || dist > maxTol * 1.25;
        }

        const prev = this._activeStroke[this._activeStroke.length - 1] ?? null;
        this._activeStroke.push({
            x: point.x,
            y: point.y,
            precision,
            status,
        });

        this.totalUserPoints++;
        this._precisionSum += precision;

        this._updateTargetCoverage(prev, point);
        this._updateEndpointCoverage(prev, point);
        this._recomputeSectionMetrics();
        this._updateCorrectionCount();
        this._recomputePercentages();
    }

    /**
     * Marks any target reference samples within tolerance of segment (a, b) as covered.
     * @param {{ x: number, y: number } | null} prev
     * @param {{ x: number, y: number }} curr
     */
    _updateTargetCoverage(prev, curr) {
        const { tol } = this._getTolerances();
        const a = prev ?? curr;
        const samples = this.blueprint.targetSamples;

        for (let i = 0; i < samples.length; i++) {
            const sample = samples[i];
            if (sample.covered) {
                continue;
            }
            const d = pointToSegmentDistance(sample, a, curr);
            if (d <= tol) {
                sample.covered = true;
                this.coveredSamples++;
            }
        }
    }

    _updateEndpointCoverage(prev, curr) {
        const endpoints = this.blueprint.targetEndpoints;
        if (!endpoints || endpoints.length === 0) {
            return;
        }
        const { tol } = this._getTolerances();
        const epTol = tol * (BLUEPRINT_CONFIG.endpointToleranceMultiplier ?? 1.25);
        const a = prev ?? curr;

        for (let i = 0; i < endpoints.length; i++) {
            const ep = endpoints[i];
            const d = pointToSegmentDistance(ep, a, curr);
            if (d < ep.minDist) {
                ep.minDist = d;
            }
            if (d <= epTol) {
                ep.hit = true;
            }
        }
    }

    _recomputeSectionMetrics() {
        const totalPolys = this.blueprint.targetPolylines.length;
        this.sectionsTotal = totalPolys;
        this.hasSkippedSection = false;
        if (totalPolys === 0) {
            this.missingSectionCount = 0;
            this.sectionsCompleted = 0;
            return;
        }

        const counts = Array.from({ length: totalPolys }, () => ({ total: 0, covered: 0 }));
        for (const s of this.blueprint.targetSamples) {
            const bucket = counts[s.pathIndex];
            if (bucket) {
                bucket.total++;
                if (s.covered) bucket.covered++;
            }
        }

        let completed = 0;
        let missing = 0;
        let skipped = false;
        for (const c of counts) {
            if (c.total === 0) continue;
            const ratio = c.covered / c.total;
            if (ratio >= 0.78) completed++;
            else missing++;
            if (c.total >= 4 && ratio < 0.5) {
                skipped = true;
            }
        }
        this.sectionsCompleted = completed;
        this.missingSectionCount = missing;
        this.hasSkippedSection = skipped;
    }

    _updateCorrectionCount() {
        const activeCount = this.strokes.filter((s) => s.length >= 2).length;
        const baseShapes = Math.max(1, this.blueprint.targetPolylines.length);
        const extraStrokes = Math.max(0, activeCount - baseShapes);
        this.correctionCount = this.clearCount + extraStrokes;
    }

    /**
     * Applies a balanced hazard penalty to accuracy and refreshes live percentages.
     * @param {number} pointsDelta
     */
    applyAccuracyPenalty(pointsDelta) {
        this._accuracyPenalty = Math.min(60, this._accuracyPenalty + Math.max(0, pointsDelta));
        this._recomputePercentages();
    }

    _recomputePercentages() {
        const secProg =
            this.totalSamples > 0
                ? Math.min(100, Math.round((this.coveredSamples / this.totalSamples) * 100))
                : 0;
        this.sectionProgressPercent = secProg;

        const secRawAcc =
            this.totalUserPoints > 0
                ? Math.round((this._precisionSum / this.totalUserPoints) * 100)
                : 0;
        this.sectionAccuracyPercent =
            this.totalUserPoints > 0
                ? Math.max(0, Math.min(100, secRawAcc - this._accuracyPenalty))
                : 0;

        if (Array.isArray(this.blueprint.sections) && this.blueprint.sections.length > 0) {
            const totalSections = this.blueprint.sections.length;
            const activeFrac = this.totalSamples > 0 ? this.coveredSamples / this.totalSamples : 0;
            this.overallProgressPercent = Math.min(
                100,
                Math.round(((this.completedSections.length + activeFrac) / totalSections) * 100)
            );
            this.progressPercent = this.overallProgressPercent;

            const prevPts = this.completedSections.reduce((sum, s) => sum + s.pointsCount, 0);
            const prevPrec = this.completedSections.reduce((sum, s) => sum + s.precisionSum, 0);
            const allPts = prevPts + this.totalUserPoints;
            const allPrec = prevPrec + this._precisionSum;
            const combinedRaw = allPts > 0 ? Math.round((allPrec / allPts) * 100) : 0;
            this.accuracyPercent =
                allPts > 0 ? Math.max(0, Math.min(100, combinedRaw - this._accuracyPenalty)) : 0;
        } else {
            this.progressPercent = secProg;
            this.overallProgressPercent = secProg;
            this.accuracyPercent = this.sectionAccuracyPercent;
        }

        const endpoints = this.blueprint.targetEndpoints ?? [];
        const { tol } = this._getTolerances();
        const epTol = tol * (BLUEPRINT_CONFIG.endpointToleranceMultiplier ?? 1.25);
        let epScoreSum = this.completedSections.reduce((s, c) => s + c.endpointsScoreSum, 0);
        let epTotal = this.completedSections.reduce((s, c) => s + c.endpointsTotal, 0);

        if (endpoints.length > 0 && this.totalUserPoints > 0) {
            epTotal += endpoints.length;
            for (const ep of endpoints) {
                if (ep.hit) {
                    const tightness = Math.max(0, Math.min(1, 1 - (ep.minDist / Math.max(1, epTol)) * 0.35));
                    epScoreSum += Math.max(0.7, tightness);
                }
            }
        }
        this.endpointAccuracyPercent = epTotal > 0 ? Math.round((epScoreSum / epTotal) * 100) : 0;
    }

    _removeLastIncompleteStroke() {
        const removed = this.strokes.pop();
        if (!removed || removed.length === 0) {
            return;
        }
        for (const pt of removed) {
            this.totalUserPoints = Math.max(0, this.totalUserPoints - 1);
            this._precisionSum = Math.max(0, this._precisionSum - pt.precision);
            if (pt.status === 'offtrack') {
                this.offTrackPoints = Math.max(0, this.offTrackPoints - 1);
            }
        }
        this._recomputeAllCoverageFromStrokes();
    }

    _recomputeAllCoverageFromStrokes() {
        const { tol } = this._getTolerances();
        const epTol = tol * (BLUEPRINT_CONFIG.endpointToleranceMultiplier ?? 1.25);
        const samples = this.blueprint.targetSamples;
        const endpoints = this.blueprint.targetEndpoints ?? [];
        this.coveredSamples = 0;

        for (let i = 0; i < samples.length; i++) {
            samples[i].covered = false;
        }
        for (const ep of endpoints) {
            ep.hit = false;
            ep.minDist = Infinity;
        }

        for (const stroke of this.strokes) {
            for (let s = 1; s < stroke.length; s++) {
                const a = stroke[s - 1];
                const b = stroke[s];
                for (let i = 0; i < samples.length; i++) {
                    if (!samples[i].covered && pointToSegmentDistance(samples[i], a, b) <= tol) {
                        samples[i].covered = true;
                        this.coveredSamples++;
                    }
                }
                for (const ep of endpoints) {
                    const d = pointToSegmentDistance(ep, a, b);
                    if (d < ep.minDist) ep.minDist = d;
                    if (d <= epTol) ep.hit = true;
                }
            }
        }

        this._recomputeSectionMetrics();
        this._updateCorrectionCount();
        this._recomputePercentages();
    }

    /**
     * Snapshot for Renderer.
     */
    getRenderState() {
        return {
            blueprint: this.blueprint,
            strokes: this.strokes,
            completedSections: this.completedSections,
            activeSectionIndex: this.activeSectionIndex,
            totalSections: Array.isArray(this.blueprint.sections)
                ? this.blueprint.sections.length
                : 1,
            drawingActive: this.drawingActive,
            progressPercent: this.progressPercent,
            sectionProgressPercent: this.sectionProgressPercent,
            sectionAccuracyPercent: this.sectionAccuracyPercent,
            accuracyPercent: this.accuracyPercent,
            endpointAccuracyPercent: this.endpointAccuracyPercent,
            coveredSamples: this.coveredSamples,
            totalSamples: this.totalSamples,
            offTrackPoints: this.offTrackPoints,
            excessiveDeviationCount: this.excessiveDeviationCount,
            excessiveDeviationActive: this.excessiveDeviationActive,
            missingSectionCount: this.missingSectionCount,
            sectionsCompleted: this.sectionsCompleted,
            sectionsTotal: this.sectionsTotal,
            correctionCount: this.correctionCount,
        };
    }
}
