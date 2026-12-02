import { PANTOGRAPH_CONFIG } from './config.js';

/**
 * Clamps a scalar value into [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

/**
 * Euclidean distance between two 2D points.
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @returns {number}
 */
export function distanceBetween(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Exact closed-form two-link planar inverse kinematics solver.
 * Returns the elbow joint position connecting origin -> elbow -> target
 * with fixed link lengths lenA and lenB, preventing NaN or collapsed elbows.
 *
 * @param {{ x: number, y: number }} origin
 * @param {{ x: number, y: number }} target
 * @param {number} lenA
 * @param {number} lenB
 * @param {number} [elbowSign=-1] -1 places elbow above the O->T chord in screen coords.
 * @returns {{ x: number, y: number }}
 */
export function solveTwoLinkIK(origin, target, lenA, lenB, elbowSign = -1) {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 1e-6) {
        return { x: origin.x + lenA, y: origin.y };
    }

    const ux = dx / dist;
    const uy = dy / dist;
    const vx = -uy;
    const vy = ux;

    const proj = (dist * dist + lenA * lenA - lenB * lenB) / (2 * dist);
    const heightSq = Math.max(0, lenA * lenA - proj * proj);
    const height = Math.sqrt(heightSq);

    return {
        x: origin.x + proj * ux + elbowSign * height * vx,
        y: origin.y + proj * uy + elbowSign * height * vy,
    };
}

/**
 * Topology blueprint descriptors prepared for 2-node (Phase 03)
 * and extensible 4-, 5-, and 6-node configurations in future phases.
 */
const TOPOLOGY_DESCRIPTORS = Object.freeze({
    2: Object.freeze({ nodeCount: 2, stageCount: 1, label: 'Two-Node Parallelogram' }),
    3: Object.freeze({ nodeCount: 3, stageCount: 2, label: 'Three-Node Compound Linkage' }),
    4: Object.freeze({ nodeCount: 4, stageCount: 3, label: 'Four-Node Compound Linkage' }),
    5: Object.freeze({ nodeCount: 5, stageCount: 4, label: 'Five-Node Orrery Linkage' }),
    6: Object.freeze({ nodeCount: 6, stageCount: 5, label: 'Six-Node Grand Horology Linkage' }),
});

/**
 * Pure 2D kinematic pantograph physics engine.
 * Keeps geometry, fixed-arm constraints, scaling math, and boundary stability
 * completely decoupled from Canvas rendering.
 */
export class PantographEngine {
    /**
     * @param {{
     *   nodeCount?: number,
     *   anchor?: { x: number, y: number },
     *   initialInput?: { x: number, y: number },
     *   armLengthA?: number,
     *   armLengthB?: number,
     *   scale?: number,
     * }} [options]
     */
    constructor(options = {}) {
        this.nodeCount = PANTOGRAPH_CONFIG.supportedNodeCounts.includes(options.nodeCount)
            ? options.nodeCount
            : PANTOGRAPH_CONFIG.defaultNodeCount;
        this.topology = TOPOLOGY_DESCRIPTORS[this.nodeCount] ?? TOPOLOGY_DESCRIPTORS[2];

        this.anchor = {
            x: options.anchor?.x ?? PANTOGRAPH_CONFIG.anchor.x,
            y: options.anchor?.y ?? PANTOGRAPH_CONFIG.anchor.y,
        };

        this.armLengthA = options.armLengthA ?? PANTOGRAPH_CONFIG.primaryArmLengthA;
        this.armLengthB = options.armLengthB ?? PANTOGRAPH_CONFIG.primaryArmLengthB;
        this.scale = clamp(
            options.scale ?? PANTOGRAPH_CONFIG.defaultScale,
            PANTOGRAPH_CONFIG.minScale,
            PANTOGRAPH_CONFIG.maxScale
        );

        this._initialInput = {
            x: options.initialInput?.x ?? PANTOGRAPH_CONFIG.initialInput.x,
            y: options.initialInput?.y ?? PANTOGRAPH_CONFIG.initialInput.y,
        };

        this.targetInput = { ...this._initialInput };
        this.input = { ...this._initialInput };
        this.output = { x: 0, y: 0 };

        this.joints = {
            anchor: { ...this.anchor },
            collarB: { x: 0, y: 0 },
            elbowA: { x: 0, y: 0 },
            collarC: { x: 0, y: 0 },
            input: { ...this.input },
            output: { ...this.output },
        };
        this._compoundJoints = null;

        this.isDragging = false;
        this.isHovered = false;
        this.isConstrained = false;
        this.isStunned = false;
        this._targetWasClamped = false;
        this._quadJoints = null;
        this._pentaJoints = null;

        this.lastInputDelta = { x: 0, y: 0 };
        this.lastOutputDelta = { x: 0, y: 0 };

        /** @type {Array<{ x: number, y: number }>} */
        this.inputTrail = [];
        /** @type {Array<{ x: number, y: number }>} */
        this.outputTrail = [];

        this.reset();
    }

    /**
     * Switches pantograph linkage topology (e.g. 2-node for Level 1, 3-node for Level 2)
     * and resets the mechanism cleanly.
     * @param {number} nodeCount
     */
    setNodeCount(nodeCount) {
        const safeCount = PANTOGRAPH_CONFIG.supportedNodeCounts.includes(nodeCount)
            ? nodeCount
            : PANTOGRAPH_CONFIG.defaultNodeCount;
        this.nodeCount = safeCount;
        this.topology = TOPOLOGY_DESCRIPTORS[safeCount] ?? TOPOLOGY_DESCRIPTORS[2];

        // 6-node, 5-node, and 4-node linkages extend reach for Grand Horology, Orrery, and Coilworks.
        if (safeCount >= 6) {
            this.armLengthA = 600;
            this.armLengthB = 600;
        } else if (safeCount === 5) {
            this.armLengthA = 560;
            this.armLengthB = 560;
        } else if (safeCount === 4) {
            this.armLengthA = 500;
            this.armLengthB = 500;
        } else {
            this.armLengthA = PANTOGRAPH_CONFIG.primaryArmLengthA;
            this.armLengthB = PANTOGRAPH_CONFIG.primaryArmLengthB;
        }

        this.reset(safeCount >= 4 ? 2.5 : PANTOGRAPH_CONFIG.defaultScale);
    }

    /**
     * Resets the pantograph to its initial calibrated pose and clears trails.
     * @param {number} [initialScale]
     */
    reset(initialScale) {
        this.scale = clamp(
            initialScale ?? (this.nodeCount >= 4 ? 2.5 : PANTOGRAPH_CONFIG.defaultScale),
            PANTOGRAPH_CONFIG.minScale,
            PANTOGRAPH_CONFIG.maxScale
        );
        this.isDragging = false;
        this.isHovered = false;
        this.isStunned = false;
        this._targetWasClamped = false;
        this.inputTrail.length = 0;
        this.outputTrail.length = 0;

        this.targetInput = { ...this._initialInput };
        const constrained = this._constrainInputPoint(this.targetInput);
        this.input = { x: constrained.x, y: constrained.y };
        this.targetInput = { ...this.input };
        this.isConstrained = constrained.wasClamped;

        this._solveGeometry();
        this.lastInputDelta = { x: 0, y: 0 };
        this.lastOutputDelta = { x: 0, y: 0 };
        this._recordTrailPoint(true);
    }

    /**
     * Returns valid radial reach bounds [minReach, maxReach] for the current scale.
     * @returns {{ minReach: number, maxReach: number, segmentA: number, segmentB: number }}
     */
    getReachLimits() {
        const segmentA = this.armLengthA / this.scale;
        const segmentB = this.armLengthB / this.scale;

        const minReach = Math.abs(segmentA - segmentB) + PANTOGRAPH_CONFIG.minReachPadding;
        const maxReach = Math.max(
            minReach + 10,
            segmentA + segmentB - PANTOGRAPH_CONFIG.maxReachPadding
        );

        return { minReach, maxReach, segmentA, segmentB };
    }

    /**
     * Adjusts pantograph scale while maintaining valid joint geometry.
     * @param {number} nextScale
     * @returns {number} Applied clamped scale.
     */
    setScale(nextScale) {
        const clamped = clamp(
            Math.round(nextScale * 100) / 100,
            PANTOGRAPH_CONFIG.minScale,
            PANTOGRAPH_CONFIG.maxScale
        );
        if (Math.abs(clamped - this.scale) < 1e-4) {
            return this.scale;
        }

        const prevInput = { ...this.input };
        const prevOutput = { ...this.output };

        this.scale = clamped;
        const checked = this._constrainInputPoint(this.targetInput);
        this.targetInput = { x: checked.x, y: checked.y };
        this.input = { x: checked.x, y: checked.y };
        this.isConstrained = checked.wasClamped;

        this._solveGeometry();
        this.lastInputDelta = {
            x: this.input.x - prevInput.x,
            y: this.input.y - prevInput.y,
        };
        this.lastOutputDelta = {
            x: this.output.x - prevOutput.x,
            y: this.output.y - prevOutput.y,
        };
        this._recordTrailPoint(true);
        return this.scale;
    }

    /**
     * Adjusts scale incrementally by deltaSteps * stepSize.
     * @param {number} direction -1 or +1
     * @returns {number}
     */
    stepScale(direction) {
        return this.setScale(this.scale + direction * PANTOGRAPH_CONFIG.scaleStep);
    }

    /**
     * Checks whether a pointer coordinate is within the input control handle.
     * @param {number} x
     * @param {number} y
     * @returns {boolean}
     */
    isPointNearControl(x, y) {
        return Math.hypot(x - this.input.x, y - this.input.y) <= PANTOGRAPH_CONFIG.dragHitRadius;
    }

    /**
     * Sets the desired input target position (used by mouse dragging).
     * @param {number} x
     * @param {number} y
     */
    setTargetPosition(x, y) {
        const constrained = this._constrainInputPoint({ x, y });
        this.targetInput.x = constrained.x;
        this.targetInput.y = constrained.y;
        this._targetWasClamped = constrained.wasClamped;
    }

    /**
     * Moves the desired input target using directional velocity and delta time.
     * @param {{ x: number, y: number }} dir
     * @param {number} dt
     */
    nudgeTarget(dir, dt) {
        if (dir.x === 0 && dir.y === 0) {
            return;
        }
        const mag = Math.hypot(dir.x, dir.y) || 1;
        const nx = dir.x / mag;
        const ny = dir.y / mag;
        const step = PANTOGRAPH_CONFIG.keyboardSpeed * dt;

        this.setTargetPosition(this.targetInput.x + nx * step, this.targetInput.y + ny * step);
    }

    /**
     * Advances smooth frame-rate-independent motion and resolves exact geometry.
     * @param {number} dt Delta time in seconds.
     */
    update(dt) {
        const prevInput = { ...this.input };
        const prevOutput = { ...this.output };

        const smoothing = 1 - Math.exp(-PANTOGRAPH_CONFIG.followStiffness * dt);
        const blendedX = this.input.x + (this.targetInput.x - this.input.x) * smoothing;
        const blendedY = this.input.y + (this.targetInput.y - this.input.y) * smoothing;

        const constrained = this._constrainInputPoint({ x: blendedX, y: blendedY });
        this.input.x = constrained.x;
        this.input.y = constrained.y;
        this.isConstrained = this._targetWasClamped || constrained.wasClamped;
        this._targetWasClamped = false;

        this._solveGeometry();

        this.lastInputDelta = {
            x: this.input.x - prevInput.x,
            y: this.input.y - prevInput.y,
        };
        this.lastOutputDelta = {
            x: this.output.x - prevOutput.x,
            y: this.output.y - prevOutput.y,
        };

        this._recordTrailPoint(false);
    }

    /**
     * Projects any candidate input point into valid kinematic reach and workspace bounds.
     * Prevents singular collapse, hyperextension, and off-screen output excursions.
     * @param {{ x: number, y: number }} candidate
     * @returns {{ x: number, y: number, wasClamped: boolean }}
     */
    _constrainInputPoint(candidate) {
        const bounds = PANTOGRAPH_CONFIG.workspaceBounds;
        const { minReach, maxReach } = this.getReachLimits();

        let x = candidate.x;
        let y = candidate.y;
        let wasClamped = false;

        // First constrain the implied output point within workspace bounds.
        const minInputX = this.anchor.x + (bounds.minX - this.anchor.x) / this.scale;
        const maxInputX = this.anchor.x + (bounds.maxX - this.anchor.x) / this.scale;
        const minInputY = this.anchor.y + (bounds.minY - this.anchor.y) / this.scale;
        const maxInputY = this.anchor.y + (bounds.maxY - this.anchor.y) / this.scale;

        const clampedX = clamp(x, Math.max(bounds.minX, minInputX), Math.min(bounds.maxX, maxInputX));
        const clampedY = clamp(y, Math.max(bounds.minY, minInputY), Math.min(bounds.maxY, maxInputY));
        if (clampedX !== x || clampedY !== y) {
            x = clampedX;
            y = clampedY;
            wasClamped = true;
        }

        // Next constrain radial distance from anchor into [minReach, maxReach].
        const dx = x - this.anchor.x;
        const dy = y - this.anchor.y;
        let dist = Math.hypot(dx, dy);

        if (dist < 1e-6) {
            x = this.anchor.x + minReach;
            y = this.anchor.y;
            return { x, y, wasClamped: true };
        }

        if (dist < minReach) {
            const ratio = minReach / dist;
            x = this.anchor.x + dx * ratio;
            y = this.anchor.y + dy * ratio;
            wasClamped = true;
        } else if (dist > maxReach) {
            const ratio = maxReach / dist;
            x = this.anchor.x + dx * ratio;
            y = this.anchor.y + dy * ratio;
            wasClamped = true;
        }

        // Re-verify output bounds after radial clamp if near a corner.
        const outX = this.anchor.x + (x - this.anchor.x) * this.scale;
        const outY = this.anchor.y + (y - this.anchor.y) * this.scale;
        if (
            outX < bounds.minX ||
            outX > bounds.maxX ||
            outY < bounds.minY ||
            outY > bounds.maxY
        ) {
            const safeOutX = clamp(outX, bounds.minX, bounds.maxX);
            const safeOutY = clamp(outY, bounds.minY, bounds.maxY);
            x = this.anchor.x + (safeOutX - this.anchor.x) / this.scale;
            y = this.anchor.y + (safeOutY - this.anchor.y) / this.scale;
            dist = Math.hypot(x - this.anchor.x, y - this.anchor.y);
            if (dist < minReach || dist > maxReach) {
                const targetDist = clamp(dist, minReach, maxReach);
                const r = targetDist / (dist || 1);
                x = this.anchor.x + (x - this.anchor.x) * r;
                y = this.anchor.y + (y - this.anchor.y) * r;
            }
            wasClamped = true;
        }

        return { x, y, wasClamped };
    }

    /**
     * Solves exact Scheiner parallelogram pantograph joint positions from
     * anchor O, constrained input P_in, fixed arm lengths, and scale k.
     * Supports both 2-node (single-stage) and 3+-node (compound multi-stage) linkages.
     */
    _solveGeometry() {
        const { segmentA, segmentB } = this.getReachLimits();

        if (this.nodeCount >= 5) {
            const stageCount = this.nodeCount >= 6 ? 5 : 4;
            const subSegA = segmentA / stageCount;
            const subSegB = segmentB / stageCount;
            const spine = [this.anchor];
            for (let i = 1; i < stageCount; i++) {
                const frac = i / stageCount;
                spine.push({
                    x: this.anchor.x + (this.input.x - this.anchor.x) * frac,
                    y: this.anchor.y + (this.input.y - this.anchor.y) * frac,
                });
            }
            spine.push({ ...this.input });

            const scalePoint = (pt) => ({
                x: this.anchor.x + (pt.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (pt.y - this.anchor.y) * this.scale,
            });

            const collarsB = [];
            const elbowsA = [];
            const relays = [];
            const collarsC = [];

            for (let s = 0; s < stageCount; s++) {
                const fromPt = spine[s];
                const toPt = spine[s + 1];
                const sign = s % 2 === 0 ? -1 : 1;
                const collarB = solveTwoLinkIK(fromPt, toPt, subSegA, subSegB, sign);
                const elbowA = scalePoint(collarB);
                const collarC = {
                    x: elbowA.x + (toPt.x - collarB.x),
                    y: elbowA.y + (toPt.y - collarB.y),
                };
                collarsB.push(collarB);
                elbowsA.push(elbowA);
                collarsC.push(collarC);
                if (s < stageCount - 1) {
                    relays.push(scalePoint(toPt));
                }
            }

            const output = scalePoint(this.input);
            this.output.x = output.x;
            this.output.y = output.y;

            this._pentaJoints = {
                stageCount,
                anchor: { ...this.anchor },
                spine,
                collarsB,
                elbowsA,
                relays,
                collarsC,
                input: { ...this.input },
                output: { ...this.output },
            };
            this._quadJoints = null;
            this._compoundJoints = null;
            this.joints = {
                anchor: { ...this.anchor },
                collarB: collarsB[0],
                elbowA: elbowsA[0],
                collarC: collarsC[stageCount - 1],
                input: { ...this.input },
                output: { ...this.output },
            };
            return;
        }

        this._pentaJoints = null;

        if (this.nodeCount === 4) {
            const thirdSegA = segmentA / 3;
            const thirdSegB = segmentB / 3;

            const m1 = {
                x: this.anchor.x + (this.input.x - this.anchor.x) / 3,
                y: this.anchor.y + (this.input.y - this.anchor.y) / 3,
            };
            const m2 = {
                x: this.anchor.x + ((this.input.x - this.anchor.x) * 2) / 3,
                y: this.anchor.y + ((this.input.y - this.anchor.y) * 2) / 3,
            };

            const collarB1 = solveTwoLinkIK(this.anchor, m1, thirdSegA, thirdSegB, -1);
            const collarB2 = solveTwoLinkIK(m1, m2, thirdSegA, thirdSegB, 1);
            const collarB3 = solveTwoLinkIK(m2, this.input, thirdSegA, thirdSegB, -1);

            const elbowA1 = {
                x: this.anchor.x + (collarB1.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (collarB1.y - this.anchor.y) * this.scale,
            };
            const relay1 = {
                x: this.anchor.x + (m1.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (m1.y - this.anchor.y) * this.scale,
            };
            const elbowA2 = {
                x: this.anchor.x + (collarB2.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (collarB2.y - this.anchor.y) * this.scale,
            };
            const relay2 = {
                x: this.anchor.x + (m2.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (m2.y - this.anchor.y) * this.scale,
            };
            const elbowA3 = {
                x: this.anchor.x + (collarB3.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (collarB3.y - this.anchor.y) * this.scale,
            };
            const output = {
                x: this.anchor.x + (this.input.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (this.input.y - this.anchor.y) * this.scale,
            };

            const collarC1 = {
                x: elbowA1.x + (m1.x - collarB1.x),
                y: elbowA1.y + (m1.y - collarB1.y),
            };
            const collarC2 = {
                x: elbowA2.x + (m2.x - collarB2.x),
                y: elbowA2.y + (m2.y - collarB2.y),
            };
            const collarC3 = {
                x: elbowA3.x + (this.input.x - collarB3.x),
                y: elbowA3.y + (this.input.y - collarB3.y),
            };

            this.output.x = output.x;
            this.output.y = output.y;

            this._quadJoints = {
                anchor: { ...this.anchor },
                collarB1,
                elbowA1,
                collarC1,
                m1,
                relay1,
                collarB2,
                elbowA2,
                collarC2,
                m2,
                relay2,
                collarB3,
                elbowA3,
                collarC3,
                input: { ...this.input },
                output: { ...this.output },
            };
            this._compoundJoints = null;
            this.joints = {
                anchor: { ...this.anchor },
                collarB: collarB1,
                elbowA: elbowA1,
                collarC: collarC3,
                input: { ...this.input },
                output: { ...this.output },
            };
            return;
        }

        this._quadJoints = null;

        if (this.nodeCount === 3) {
            const halfSegA = segmentA * 0.5;
            const halfSegB = segmentB * 0.5;

            const midInput = {
                x: this.anchor.x + (this.input.x - this.anchor.x) * 0.5,
                y: this.anchor.y + (this.input.y - this.anchor.y) * 0.5,
            };

            const collarB1 = solveTwoLinkIK(this.anchor, midInput, halfSegA, halfSegB, -1);
            const collarB2 = solveTwoLinkIK(midInput, this.input, halfSegA, halfSegB, 1);

            const elbowA1 = {
                x: this.anchor.x + (collarB1.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (collarB1.y - this.anchor.y) * this.scale,
            };
            const relayMid = {
                x: this.anchor.x + (midInput.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (midInput.y - this.anchor.y) * this.scale,
            };
            const elbowA2 = {
                x: this.anchor.x + (collarB2.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (collarB2.y - this.anchor.y) * this.scale,
            };
            const output = {
                x: this.anchor.x + (this.input.x - this.anchor.x) * this.scale,
                y: this.anchor.y + (this.input.y - this.anchor.y) * this.scale,
            };

            const collarC1 = {
                x: elbowA1.x + (midInput.x - collarB1.x),
                y: elbowA1.y + (midInput.y - collarB1.y),
            };
            const collarC2 = {
                x: elbowA2.x + (this.input.x - collarB2.x),
                y: elbowA2.y + (this.input.y - collarB2.y),
            };

            this.output.x = output.x;
            this.output.y = output.y;

            this._compoundJoints = {
                anchor: { ...this.anchor },
                collarB1,
                elbowA1,
                collarC1,
                midInput,
                relayMid,
                collarB2,
                elbowA2,
                collarC2,
                input: { ...this.input },
                output: { ...this.output },
            };

            this.joints = {
                anchor: { ...this.anchor },
                collarB: collarB1,
                elbowA: elbowA1,
                collarC: collarC2,
                input: { ...this.input },
                output: { ...this.output },
            };
            return;
        }

        this._compoundJoints = null;

        // 2-Node single-stage parallelogram
        const collarB = solveTwoLinkIK(this.anchor, this.input, segmentA, segmentB, -1);

        const elbowA = {
            x: this.anchor.x + (collarB.x - this.anchor.x) * this.scale,
            y: this.anchor.y + (collarB.y - this.anchor.y) * this.scale,
        };

        const output = {
            x: this.anchor.x + (this.input.x - this.anchor.x) * this.scale,
            y: this.anchor.y + (this.input.y - this.anchor.y) * this.scale,
        };

        const collarC = {
            x: elbowA.x + (this.input.x - collarB.x),
            y: elbowA.y + (this.input.y - collarB.y),
        };

        this.output.x = output.x;
        this.output.y = output.y;

        this.joints = {
            anchor: { ...this.anchor },
            collarB,
            elbowA,
            collarC,
            input: { ...this.input },
            output: { ...this.output },
        };
    }

    /**
     * @param {boolean} force
     */
    _recordTrailPoint(force) {
        const maxPts = PANTOGRAPH_CONFIG.trailMaxPoints;
        const minDist = PANTOGRAPH_CONFIG.trailMinDistance;

        const lastIn = this.inputTrail[this.inputTrail.length - 1];
        if (force || !lastIn || distanceBetween(lastIn, this.input) >= minDist) {
            this.inputTrail.push({ x: this.input.x, y: this.input.y });
            if (this.inputTrail.length > maxPts) {
                this.inputTrail.shift();
            }
        }

        const lastOut = this.outputTrail[this.outputTrail.length - 1];
        if (force || !lastOut || distanceBetween(lastOut, this.output) >= minDist * this.scale) {
            this.outputTrail.push({ x: this.output.x, y: this.output.y });
            if (this.outputTrail.length > maxPts) {
                this.outputTrail.shift();
            }
        }
    }

    /**
     * Returns an immutable-style view snapshot consumed by Renderer.
     */
    getRenderState() {
        const reach = this.getReachLimits();
        const isLive = !this.isStunned;

        if (this.nodeCount >= 5 && this._pentaJoints) {
            const p = this._pentaJoints;
            const stageCount = p.stageCount ?? 4;
            const joints = [{ id: 'anchor', role: 'anchor', active: true, x: p.anchor.x, y: p.anchor.y }];
            const arms = [];

            for (let s = 0; s < stageCount; s++) {
                const startPrimary = s === 0 ? p.anchor : p.relays[s - 1];
                const endPrimary = s < stageCount - 1 ? p.relays[s] : p.output;
                const spineMid = p.spine[s + 1];

                arms.push(
                    { id: `primary-a${s + 1}`, from: startPrimary, to: p.elbowsA[s], kind: 'primary', graduated: true },
                    { id: `primary-b${s + 1}`, from: p.elbowsA[s], to: endPrimary, kind: 'primary', graduated: true },
                    { id: `linkage-b${s + 1}-m`, from: p.collarsB[s], to: spineMid, kind: 'secondary', graduated: false },
                    { id: `linkage-m-c${s + 1}`, from: spineMid, to: p.collarsC[s], kind: 'secondary', graduated: false }
                );

                joints.push(
                    { id: `collarB${s + 1}`, role: 'pivot', active: false, x: p.collarsB[s].x, y: p.collarsB[s].y },
                    { id: `elbowA${s + 1}`, role: 'elbow', active: isLive, x: p.elbowsA[s].x, y: p.elbowsA[s].y },
                    { id: `collarC${s + 1}`, role: 'pivot', active: false, x: p.collarsC[s].x, y: p.collarsC[s].y }
                );
                if (s < stageCount - 1) {
                    joints.push(
                        { id: `m${s + 1}`, role: 'pivot', active: isLive, x: spineMid.x, y: spineMid.y },
                        { id: `relay${s + 1}`, role: 'relay', active: isLive, x: p.relays[s].x, y: p.relays[s].y }
                    );
                }
            }
            joints.push(
                { id: 'input', role: 'input', active: isLive, x: p.input.x, y: p.input.y },
                { id: 'output', role: 'output', active: isLive, x: p.output.x, y: p.output.y }
            );

            return {
                nodeCount: this.nodeCount,
                topologyLabel: this.topology.label,
                scale: this.scale,
                anchor: p.anchor,
                input: p.input,
                output: p.output,
                joints,
                arms,
                reachLimits: reach,
                isDragging: this.isDragging,
                isHovered: this.isHovered,
                isConstrained: this.isConstrained,
                isStunned: this.isStunned,
                inputTrail: this.inputTrail,
                outputTrail: this.outputTrail,
            };
        }

        if (this.nodeCount === 4 && this._quadJoints) {
            const q = this._quadJoints;
            return {
                nodeCount: this.nodeCount,
                topologyLabel: this.topology.label,
                scale: this.scale,
                anchor: q.anchor,
                input: q.input,
                output: q.output,
                joints: [
                    { id: 'anchor', role: 'anchor', active: true, x: q.anchor.x, y: q.anchor.y },
                    { id: 'collarB1', role: 'pivot', active: false, x: q.collarB1.x, y: q.collarB1.y },
                    { id: 'elbowA1', role: 'elbow', active: isLive, x: q.elbowA1.x, y: q.elbowA1.y },
                    { id: 'collarC1', role: 'pivot', active: false, x: q.collarC1.x, y: q.collarC1.y },
                    { id: 'm1', role: 'pivot', active: false, x: q.m1.x, y: q.m1.y },
                    { id: 'relay1', role: 'relay', active: isLive, x: q.relay1.x, y: q.relay1.y },
                    { id: 'collarB2', role: 'pivot', active: false, x: q.collarB2.x, y: q.collarB2.y },
                    { id: 'elbowA2', role: 'elbow', active: isLive, x: q.elbowA2.x, y: q.elbowA2.y },
                    { id: 'collarC2', role: 'pivot', active: false, x: q.collarC2.x, y: q.collarC2.y },
                    { id: 'm2', role: 'pivot', active: false, x: q.m2.x, y: q.m2.y },
                    { id: 'relay2', role: 'relay', active: isLive, x: q.relay2.x, y: q.relay2.y },
                    { id: 'collarB3', role: 'pivot', active: false, x: q.collarB3.x, y: q.collarB3.y },
                    { id: 'elbowA3', role: 'elbow', active: isLive, x: q.elbowA3.x, y: q.elbowA3.y },
                    { id: 'collarC3', role: 'pivot', active: false, x: q.collarC3.x, y: q.collarC3.y },
                    { id: 'input', role: 'input', active: isLive, x: q.input.x, y: q.input.y },
                    { id: 'output', role: 'output', active: isLive, x: q.output.x, y: q.output.y },
                ],
                arms: [
                    { id: 'primary-a1', from: q.anchor, to: q.elbowA1, kind: 'primary', graduated: true },
                    { id: 'primary-b1', from: q.elbowA1, to: q.relay1, kind: 'primary', graduated: true },
                    { id: 'primary-a2', from: q.relay1, to: q.elbowA2, kind: 'primary', graduated: true },
                    { id: 'primary-b2', from: q.elbowA2, to: q.relay2, kind: 'primary', graduated: true },
                    { id: 'primary-a3', from: q.relay2, to: q.elbowA3, kind: 'primary', graduated: true },
                    { id: 'primary-b3', from: q.elbowA3, to: q.output, kind: 'primary', graduated: true },
                    { id: 'linkage-b1-m1', from: q.collarB1, to: q.m1, kind: 'secondary', graduated: false },
                    { id: 'linkage-m1-c1', from: q.m1, to: q.collarC1, kind: 'secondary', graduated: false },
                    { id: 'linkage-b2-m2', from: q.collarB2, to: q.m2, kind: 'secondary', graduated: false },
                    { id: 'linkage-m2-c2', from: q.m2, to: q.collarC2, kind: 'secondary', graduated: false },
                    { id: 'linkage-b3-in', from: q.collarB3, to: q.input, kind: 'secondary', graduated: false },
                    { id: 'linkage-in-c3', from: q.input, to: q.collarC3, kind: 'secondary', graduated: false },
                ],
                reachLimits: reach,
                isDragging: this.isDragging,
                isHovered: this.isHovered,
                isConstrained: this.isConstrained,
                isStunned: this.isStunned,
                inputTrail: this.inputTrail,
                outputTrail: this.outputTrail,
            };
        }

        if (this.nodeCount === 3 && this._compoundJoints) {
            const j = this._compoundJoints;
            return {
                nodeCount: this.nodeCount,
                topologyLabel: this.topology.label,
                scale: this.scale,
                anchor: j.anchor,
                input: j.input,
                output: j.output,
                joints: [
                    { id: 'anchor', role: 'anchor', active: true, x: j.anchor.x, y: j.anchor.y },
                    { id: 'collarB1', role: 'pivot', active: false, x: j.collarB1.x, y: j.collarB1.y },
                    { id: 'elbowA1', role: 'elbow', active: isLive, x: j.elbowA1.x, y: j.elbowA1.y },
                    { id: 'collarC1', role: 'pivot', active: false, x: j.collarC1.x, y: j.collarC1.y },
                    { id: 'midInput', role: 'pivot', active: false, x: j.midInput.x, y: j.midInput.y },
                    { id: 'relayMid', role: 'relay', active: isLive, x: j.relayMid.x, y: j.relayMid.y },
                    { id: 'collarB2', role: 'pivot', active: false, x: j.collarB2.x, y: j.collarB2.y },
                    { id: 'elbowA2', role: 'elbow', active: isLive, x: j.elbowA2.x, y: j.elbowA2.y },
                    { id: 'collarC2', role: 'pivot', active: false, x: j.collarC2.x, y: j.collarC2.y },
                    { id: 'input', role: 'input', active: isLive, x: j.input.x, y: j.input.y },
                    { id: 'output', role: 'output', active: isLive, x: j.output.x, y: j.output.y },
                ],
                arms: [
                    { id: 'primary-a1', from: j.anchor, to: j.elbowA1, kind: 'primary', graduated: true },
                    { id: 'primary-b1', from: j.elbowA1, to: j.relayMid, kind: 'primary', graduated: true },
                    { id: 'primary-a2', from: j.relayMid, to: j.elbowA2, kind: 'primary', graduated: true },
                    { id: 'primary-b2', from: j.elbowA2, to: j.output, kind: 'primary', graduated: true },
                    { id: 'linkage-b1-mid', from: j.collarB1, to: j.midInput, kind: 'secondary', graduated: false },
                    { id: 'linkage-mid-c1', from: j.midInput, to: j.collarC1, kind: 'secondary', graduated: false },
                    { id: 'linkage-b2-in', from: j.collarB2, to: j.input, kind: 'secondary', graduated: false },
                    { id: 'linkage-in-c2', from: j.input, to: j.collarC2, kind: 'secondary', graduated: false },
                ],
                reachLimits: reach,
                isDragging: this.isDragging,
                isHovered: this.isHovered,
                isConstrained: this.isConstrained,
                inputTrail: this.inputTrail,
                outputTrail: this.outputTrail,
            };
        }

        const { anchor, collarB, elbowA, collarC, input, output } = this.joints;

        return {
            nodeCount: this.nodeCount,
            topologyLabel: this.topology.label,
            scale: this.scale,
            anchor,
            input,
            output,
            joints: [
                { id: 'anchor', role: 'anchor', active: true, x: anchor.x, y: anchor.y },
                { id: 'collarB', role: 'pivot', active: false, x: collarB.x, y: collarB.y },
                { id: 'elbowA', role: 'elbow', active: isLive, x: elbowA.x, y: elbowA.y },
                { id: 'collarC', role: 'pivot', active: false, x: collarC.x, y: collarC.y },
                { id: 'input', role: 'input', active: isLive, x: input.x, y: input.y },
                { id: 'output', role: 'output', active: isLive, x: output.x, y: output.y },
            ],
            arms: [
                { id: 'primary-a', from: anchor, to: elbowA, kind: 'primary', graduated: true },
                { id: 'primary-b', from: elbowA, to: output, kind: 'primary', graduated: true },
                { id: 'linkage-b-in', from: collarB, to: input, kind: 'secondary', graduated: false },
                { id: 'linkage-in-c', from: input, to: collarC, kind: 'secondary', graduated: false },
            ],
            reachLimits: reach,
            isDragging: this.isDragging,
            isHovered: this.isHovered,
            isConstrained: this.isConstrained,
            inputTrail: this.inputTrail,
            outputTrail: this.outputTrail,
        };
    }

    /**
     * Exposes mathematical invariant metrics for verification and debugging.
     */
    getDiagnostics() {
        if (this.nodeCount >= 5 && this._pentaJoints) {
            const p = this._pentaJoints;
            const stageCount = p.stageCount ?? 4;
            const subA = this.armLengthA / stageCount;
            const subB = this.armLengthB / stageCount;
            let armALength = 0;
            let armBLength = 0;
            let armAError = 0;
            let armBError = 0;

            for (let s = 0; s < stageCount; s++) {
                const fromPt = s === 0 ? p.anchor : p.relays[s - 1];
                const toPt = s < stageCount - 1 ? p.relays[s] : p.output;
                const segA = distanceBetween(fromPt, p.elbowsA[s]);
                const segB = distanceBetween(p.elbowsA[s], toPt);
                armALength += segA;
                armBLength += segB;
                armAError = Math.max(armAError, Math.abs(segA - subA));
                armBError = Math.max(armBError, Math.abs(segB - subB));
            }

            const distIn = distanceBetween(p.anchor, p.input);
            const distOut = distanceBetween(p.anchor, p.output);
            const measuredScaleRatio = distIn > 1e-6 ? distOut / distIn : this.scale;
            const cross =
                (p.input.x - p.anchor.x) * (p.output.y - p.anchor.y) -
                (p.input.y - p.anchor.y) * (p.output.x - p.anchor.x);

            return {
                nodeCount: this.nodeCount,
                armALength,
                armBLength,
                armAError,
                armBError,
                expectedScale: this.scale,
                measuredScaleRatio,
                scaleError: Math.abs(measuredScaleRatio - this.scale),
                collinearityError: Math.abs(cross),
            };
        }

        if (this.nodeCount === 4 && this._quadJoints) {
            const q = this._quadJoints;
            const thirdA = this.armLengthA / 3;
            const thirdB = this.armLengthB / 3;

            const s1 = distanceBetween(q.anchor, q.elbowA1);
            const s2 = distanceBetween(q.elbowA1, q.relay1);
            const s3 = distanceBetween(q.relay1, q.elbowA2);
            const s4 = distanceBetween(q.elbowA2, q.relay2);
            const s5 = distanceBetween(q.relay2, q.elbowA3);
            const s6 = distanceBetween(q.elbowA3, q.output);

            const distIn = distanceBetween(q.anchor, q.input);
            const distOut = distanceBetween(q.anchor, q.output);
            const measuredScaleRatio = distIn > 1e-6 ? distOut / distIn : this.scale;
            const cross =
                (q.input.x - q.anchor.x) * (q.output.y - q.anchor.y) -
                (q.input.y - q.anchor.y) * (q.output.x - q.anchor.x);

            return {
                nodeCount: this.nodeCount,
                armALength: s1 + s3 + s5,
                armBLength: s2 + s4 + s6,
                armAError: Math.max(Math.abs(s1 - thirdA), Math.abs(s3 - thirdA), Math.abs(s5 - thirdA)),
                armBError: Math.max(Math.abs(s2 - thirdB), Math.abs(s4 - thirdB), Math.abs(s6 - thirdB)),
                expectedScale: this.scale,
                measuredScaleRatio,
                scaleError: Math.abs(measuredScaleRatio - this.scale),
                collinearityError: Math.abs(cross),
            };
        }

        if (this.nodeCount === 3 && this._compoundJoints) {
            const j = this._compoundJoints;
            const halfA = this.armLengthA * 0.5;
            const halfB = this.armLengthB * 0.5;

            const seg1 = distanceBetween(j.anchor, j.elbowA1);
            const seg2 = distanceBetween(j.elbowA1, j.relayMid);
            const seg3 = distanceBetween(j.relayMid, j.elbowA2);
            const seg4 = distanceBetween(j.elbowA2, j.output);

            const distIn = distanceBetween(j.anchor, j.input);
            const distOut = distanceBetween(j.anchor, j.output);
            const measuredScaleRatio = distIn > 1e-6 ? distOut / distIn : this.scale;
            const cross =
                (j.input.x - j.anchor.x) * (j.output.y - j.anchor.y) -
                (j.input.y - j.anchor.y) * (j.output.x - j.anchor.x);

            return {
                nodeCount: this.nodeCount,
                armALength: seg1 + seg3,
                armBLength: seg2 + seg4,
                armAError: Math.max(Math.abs(seg1 - halfA), Math.abs(seg3 - halfA)),
                armBError: Math.max(Math.abs(seg2 - halfB), Math.abs(seg4 - halfB)),
                expectedScale: this.scale,
                measuredScaleRatio,
                scaleError: Math.abs(measuredScaleRatio - this.scale),
                collinearityError: Math.abs(cross),
            };
        }

        const { anchor, collarB, elbowA, collarC, input, output } = this.joints;

        const actualArmA = distanceBetween(anchor, elbowA);
        const actualArmB = distanceBetween(elbowA, output);
        const actualLinkBIn = distanceBetween(collarB, input);
        const actualLinkInC = distanceBetween(input, collarC);

        const expectedLinkBIn = this.armLengthB / this.scale;
        const expectedLinkInC = this.armLengthA * (1 - 1 / this.scale);

        const distIn = distanceBetween(anchor, input);
        const distOut = distanceBetween(anchor, output);
        const measuredScaleRatio = distIn > 1e-6 ? distOut / distIn : this.scale;

        // Cross product check for collinearity of O, input, output
        const cross =
            (input.x - anchor.x) * (output.y - anchor.y) -
            (input.y - anchor.y) * (output.x - anchor.x);

        return {
            armALength: actualArmA,
            armBLength: actualArmB,
            armAError: Math.abs(actualArmA - this.armLengthA),
            armBError: Math.abs(actualArmB - this.armLengthB),
            linkBInError: Math.abs(actualLinkBIn - expectedLinkBIn),
            linkInCError: Math.abs(actualLinkInC - expectedLinkInC),
            expectedScale: this.scale,
            measuredScaleRatio,
            scaleError: Math.abs(measuredScaleRatio - this.scale),
            collinearityError: Math.abs(cross),
        };
    }
}
