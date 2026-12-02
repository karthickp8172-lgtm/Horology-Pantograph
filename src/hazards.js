import { HAZARD_CONFIG } from './config.js';
import { pointToSegmentDistance } from './tracing.js';

export const WaterPhase = Object.freeze({
    SAFE: 'SAFE',
    WARNING: 'WARNING',
    RISING: 'RISING',
    HIGH_WATER: 'HIGH_WATER',
    RECEDING: 'RECEDING',
});

export const CoilState = Object.freeze({
    RESTING: 'RESTING',
    WARNING: 'WARNING',
    SLIPPING: 'SLIPPING',
});

export const ObstacleType = Object.freeze({
    GEAR_BARRIER: 'gear_barrier',
    SLIDING_BLOCK: 'sliding_block',
    MOVING_PLATFORM: 'moving_platform',
    PENDULUM_HAMMER: 'pendulum_hammer',
    CLOCKWORK_ARM: 'clockwork_arm',
});

export const ObstacleState = Object.freeze({
    RESTING: 'RESTING',
    WARNING: 'WARNING',
    ACTIVE: 'ACTIVE',
});

/**
 * Smooth cubic hermite interpolation in [0, 1].
 * @param {number} t
 * @returns {number}
 */
function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
}

/**
 * Returns smallest unsigned angular separation in [0, PI].
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function wrapAngleDiff(a, b) {
    const twoPi = Math.PI * 2;
    let diff = Math.abs((a - b) % twoPi);
    if (diff > Math.PI) {
        diff = twoPi - diff;
    }
    return diff;
}

/**
 * Orientation cross product (b - a) x (c - a) for 2D intersection tests.
 */
function orient2d(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointOnBox(p, a, b) {
    return (
        p.x >= Math.min(a.x, b.x) - 1e-6 &&
        p.x <= Math.max(a.x, b.x) + 1e-6 &&
        p.y >= Math.min(a.y, b.y) - 1e-6 &&
        p.y <= Math.max(a.y, b.y) + 1e-6
    );
}

/**
 * Exact closed-form 2D segment-to-segment distance.
 * @param {{ x: number, y: number }} a1
 * @param {{ x: number, y: number }} a2
 * @param {{ x: number, y: number }} b1
 * @param {{ x: number, y: number }} b2
 * @returns {number}
 */
export function segmentToSegmentDistance(a1, a2, b1, b2) {
    const d1 = orient2d(a1, a2, b1);
    const d2 = orient2d(a1, a2, b2);
    const d3 = orient2d(b1, b2, a1);
    const d4 = orient2d(b1, b2, a2);

    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
        return 0;
    }
    if (Math.abs(d1) < 1e-6 && pointOnBox(b1, a1, a2)) return 0;
    if (Math.abs(d2) < 1e-6 && pointOnBox(b2, a1, a2)) return 0;
    if (Math.abs(d3) < 1e-6 && pointOnBox(a1, b1, b2)) return 0;
    if (Math.abs(d4) < 1e-6 && pointOnBox(a2, b1, b2)) return 0;

    return Math.min(
        pointToSegmentDistance(a1, b1, b2),
        pointToSegmentDistance(a2, b1, b2),
        pointToSegmentDistance(b1, a1, a2),
        pointToSegmentDistance(b2, a1, a2)
    );
}

/**
 * Parametric slab intersection test between segment p1->p2 and padded AABB.
 * @param {{ x: number, y: number }} p1
 * @param {{ x: number, y: number }} p2
 * @param {number} minX
 * @param {number} maxX
 * @param {number} minY
 * @param {number} maxY
 * @param {number} [pad=0]
 * @returns {boolean}
 */
export function segmentIntersectsAABB(p1, p2, minX, maxX, minY, maxY, pad = 0) {
    const x0 = minX - pad;
    const x1 = maxX + pad;
    const y0 = minY - pad;
    const y1 = maxY + pad;

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    let tMin = 0;
    let tMax = 1;

    const axes = [
        [-dx, p1.x - x0],
        [dx, x1 - p1.x],
        [-dy, p1.y - y0],
        [dy, y1 - p1.y],
    ];
    for (const [p, q] of axes) {
        if (Math.abs(p) < 1e-8) {
            if (q < 0) return false;
        } else {
            const ratio = q / p;
            if (p < 0) {
                if (ratio > tMax) return false;
                if (ratio > tMin) tMin = ratio;
            } else {
                if (ratio < tMin) return false;
                if (ratio < tMax) tMax = ratio;
            }
        }
    }

    return tMin <= tMax;
}

/**
 * Manages Level 2 environmental hazards:
 * 1) 10-second repeating rising-water cycle submerging lower control levers.
 * 2) Animated slipping mainspring coils with warning animations & cooldowns.
 * Completely inactive in Level 1.
 */
export class HazardSystem {
    constructor() {
        this.enabled = false;
        this.levelNumber = 2;
        this.challengeIndex = 0;
        this.elapsedTime = 0;
        this.obstacleElapsedTime = 0;
        this.hazardTimeScale = 1.0;
        this.waterTimeScale = 1.0;
        this.waterCycleTime = 0;
        this._waterCycleIndex = 0;
        this._waterBubbleTimer = 0;
        this._waterProfile = HAZARD_CONFIG.waterCycle;
        this.maxHazardHits = HAZARD_CONFIG.maxHazardHits;
        this.escalationTier = 0;
        this.escalationMultiplier = 1.0;
        this.escalationLabel = 'Tier I · Steady';

        this.water = {
            phase: WaterPhase.SAFE,
            levelRatio: 0,
            levelPercent: 0,
            waterY: HAZARD_CONFIG.waterCycle.lowWaterY,
            leversSubmerged: false,
            inputSubmerged: false,
            submergedNodeIds: [],
            surgeLabel: '',
            isExtreme: false,
            countdownSeconds: 6.0,
            countdownLabel: 'Rise in 6.0s',
        };

        /** @type {Array<{ id: string, pattern?: string, x: number, y: number, angle: number, start: { x: number, y: number }, end: { x: number, y: number }, center?: { x: number, y: number }, rx?: number, ry?: number, bowX?: number, bowY?: number, radius: number, dangerRadius: number, cycleSeconds: number, warningDuration: number, initialOffset: number, state: string, isDangerous: boolean, warningPulse: number }>} */
        this.coils = [];

        /** @type {Array<object>} */
        this.obstacles = [];

        /** @type {Array<{ x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size?: number }>} */
        this.sparks = [];

        /** @type {Array<{ x: number, y: number, radius: number, maxRadius: number, life: number, maxLife: number }>} */
        this.impactRings = [];

        /** @type {Array<{ x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number }>} */
        this.splashes = [];

        /** @type {Array<{ x: number, y: number, radius: number, maxRadius: number, life: number, maxLife: number }>} */
        this.waterRipples = [];

        this.collisionCooldown = 0;
        this.recoveryStunRemaining = 0;
        this.shakeRemaining = 0;
        this.hazardHits = 0;
        this.scorePenalty = 0;
        this.accuracyPenalty = 0;
        this.blockedLeverFlash = 0;
        this.lastImpact = null;

        this.reset(false, 2, 0);
    }

    /**
     * Resets all hazard timers, water phase, coils, Level 3 moving obstacles, and penalties.
     * Supports Level 2 and Level 3 difficulty profiles without duplicating hazard code.
     * @param {boolean} enabled True when running Level 2 or Level 3.
     * @param {number} [levelNumber=2]
     * @param {number} [challengeIndex=0]
     */
    reset(enabled, levelNumber = 2, challengeIndex = 0) {
        this.enabled = Boolean(enabled);
        this.levelNumber = levelNumber;
        this.challengeIndex = challengeIndex;
        this._waterProfile =
            levelNumber === 5
                ? HAZARD_CONFIG.level5WaterCycle
                : levelNumber === 4
                    ? HAZARD_CONFIG.level4WaterCycle
                    : levelNumber === 3
                        ? HAZARD_CONFIG.level3WaterCycle
                        : HAZARD_CONFIG.waterCycle;
        const isL3Finale = levelNumber === 3 && challengeIndex === 3;
        const isL4Finale = levelNumber === 4 && challengeIndex === 3;
        const coilConfigs =
            levelNumber === 5
                ? (challengeIndex === 0
                      ? HAZARD_CONFIG.level5Coils.slice(0, 3)
                      : HAZARD_CONFIG.level5Coils)
                : levelNumber === 4
                    ? (isL4Finale
                          ? HAZARD_CONFIG.level4Coils
                          : HAZARD_CONFIG.level4Coils.slice(
                                0,
                                Math.min(HAZARD_CONFIG.level4Coils.length, challengeIndex + 2)
                            ))
                    : levelNumber === 3
                        ? HAZARD_CONFIG.level3Coils
                        : HAZARD_CONFIG.coils;
        this.maxHazardHits =
            levelNumber === 5
                ? (HAZARD_CONFIG.level5MaxHazardHits ?? 7)
                : isL4Finale
                    ? (HAZARD_CONFIG.level4FinaleMaxHazardHits ?? 7)
                    : levelNumber === 4
                        ? (HAZARD_CONFIG.level4MaxHazardHits ?? 6)
                        : isL3Finale
                            ? (HAZARD_CONFIG.level3FinaleMaxHazardHits ?? 6)
                            : levelNumber === 3
                                ? HAZARD_CONFIG.level3MaxHazardHits
                                : HAZARD_CONFIG.maxHazardHits;

        this.elapsedTime = 0;
        this.obstacleElapsedTime = 0;
        this.hazardTimeScale =
            levelNumber === 5
                ? ([0.95, 1.04, 1.12][challengeIndex] ?? 1.0)
                : isL4Finale
                    ? 0.88
                    : levelNumber === 4
                        ? ([0.88, 1.0, 1.12][challengeIndex] ?? 1.0)
                        : isL3Finale
                            ? 0.88
                            : 1.0;
        this.waterTimeScale = 1.0;
        this.waterCycleTime = 0;
        this._waterCycleIndex = 0;
        this._waterBubbleTimer = 0;
        this.escalationTier = 0;
        this.escalationMultiplier = 1.0;
        this.escalationLabel = HAZARD_CONFIG.level5Escalation?.tierLabels?.[0] ?? 'Tier I · Steady';
        this.collisionCooldown = 0;
        this.recoveryStunRemaining = 0;
        this.shakeRemaining = 0;
        this.hazardHits = 0;
        this.scorePenalty = 0;
        this.accuracyPenalty = 0;
        this.blockedLeverFlash = 0;
        this.lastImpact = null;
        this.sparks = [];
        this.impactRings = [];
        this.splashes = [];
        this.waterRipples = [];

        const initialWaterEnv = this._waterProfile.surgeProfiles
            ? this._waterProfile.surgeProfiles[0]
            : this._waterProfile;
        const riseStart = initialWaterEnv.safeDuration + initialWaterEnv.warningDuration;
        this.water = {
            phase: WaterPhase.SAFE,
            levelRatio: 0,
            levelPercent: 0,
            waterY: this._waterProfile.lowWaterY,
            leversSubmerged: false,
            inputSubmerged: false,
            submergedNodeIds: [],
            surgeLabel: initialWaterEnv.label ?? '',
            isExtreme: Boolean(this._waterProfile.surgeProfiles),
            countdownSeconds: riseStart,
            countdownLabel: `Rise in ${riseStart.toFixed(1)}s`,
        };

        this.coils = coilConfigs.map((cfg) => ({
            id: cfg.id,
            pattern: cfg.pattern ?? 'linear',
            x: cfg.start.x,
            y: cfg.start.y,
            angle: 0,
            start: { ...cfg.start },
            end: { ...cfg.end },
            center: cfg.center ? { ...cfg.center } : null,
            rx: cfg.rx ?? 0,
            ry: cfg.ry ?? 0,
            bowX: cfg.bowX ?? 0,
            bowY: cfg.bowY ?? 0,
            radius: cfg.radius,
            dangerRadius: cfg.dangerRadius,
            cycleSeconds: cfg.cycleSeconds,
            warningDuration: cfg.warningDuration,
            initialOffset: cfg.initialOffset,
            state: CoilState.RESTING,
            isDangerous: false,
            warningPulse: 0,
        }));

        const arrangementList =
            levelNumber === 5
                ? (HAZARD_CONFIG.level5Obstacles ?? [])
                : levelNumber === 4
                    ? (HAZARD_CONFIG.level4Obstacles ?? [])
                    : levelNumber === 3
                        ? (HAZARD_CONFIG.level3Obstacles ?? [])
                        : [];
        const obstacleConfigs =
            levelNumber >= 3
                ? (arrangementList[challengeIndex] ?? arrangementList[0] ?? [])
                : [];
        this.obstacles = obstacleConfigs.map((cfg) => this._createObstacleInstance(cfg));
    }

    /**
     * Instantiates an obstacle state object clamped strictly within chamber interior bounds.
     * @param {object} cfg
     */
    _createObstacleInstance(cfg) {
        const bounds = HAZARD_CONFIG.chamberStructures.interiorBounds;
        const base = {
            ...cfg,
            state: ObstacleState.RESTING,
            isDangerous: false,
            warningPulse: 0,
            activationCountdown: Math.max(0, (cfg.activationDelay ?? 3.0) - this.elapsedTime),
        };

        if (cfg.type === ObstacleType.GEAR_BARRIER) {
            const pad = cfg.outerRadius + cfg.toothDepth;
            return {
                ...base,
                x: Math.max(bounds.minX + pad, Math.min(bounds.maxX - pad, cfg.x)),
                y: Math.max(bounds.minY + pad, Math.min(bounds.maxY - pad, cfg.y)),
                angle: 0,
            };
        }

        if (cfg.type === ObstacleType.SLIDING_BLOCK || cfg.type === ObstacleType.MOVING_PLATFORM) {
            const halfW = cfg.width * 0.5;
            const halfH = cfg.height * 0.5;
            const safeStartX = Math.max(bounds.minX + halfW, Math.min(bounds.maxX - halfW, cfg.start.x));
            const safeEndX = Math.max(bounds.minX + halfW, Math.min(bounds.maxX - halfW, cfg.end.x));
            const safeStartY = Math.max(bounds.minY + halfH, Math.min(bounds.maxY - halfH, cfg.start.y));
            const safeEndY = Math.max(
                bounds.minY + halfH,
                Math.min(bounds.maxY - halfH, cfg.end?.y ?? cfg.start.y)
            );
            return {
                ...base,
                start: { x: safeStartX, y: safeStartY },
                end: { x: safeEndX, y: safeEndY },
                x: safeStartX,
                y: safeStartY,
            };
        }

        if (cfg.type === ObstacleType.PENDULUM_HAMMER) {
            const headAngle = cfg.minAngle;
            const clampedHead = this._clampPointToInterior(
                cfg.pivot.x + Math.cos(headAngle) * cfg.length,
                cfg.pivot.y + Math.sin(headAngle) * cfg.length,
                cfg.headRadius
            );
            return {
                ...base,
                pivot: { ...cfg.pivot },
                angle: headAngle,
                headX: clampedHead.x,
                headY: clampedHead.y,
            };
        }

        // CLOCKWORK_ARM
        const restAngle = cfg.restAngle ?? -Math.PI * 0.5;
        const armReach = cfg.tipRadius ?? 10;
        const tip = this._clampPointToInterior(
            cfg.pivot.x + Math.cos(restAngle) * cfg.length,
            cfg.pivot.y + Math.sin(restAngle) * cfg.length,
            armReach
        );
        const tail = this._clampPointToInterior(
            cfg.pivot.x - Math.cos(restAngle) * (cfg.tailLength ?? 0),
            cfg.pivot.y - Math.sin(restAngle) * (cfg.tailLength ?? 0),
            armReach
        );
        return {
            ...base,
            pivot: { ...cfg.pivot },
            angle: restAngle,
            tipX: tip.x,
            tipY: tip.y,
            tailX: tail.x,
            tailY: tail.y,
        };
    }

    /**
     * Prevents any obstacle extent from crossing fixed chamber pillars, bridge, or platforms.
     * @param {number} x
     * @param {number} y
     * @param {number} pad
     */
    _clampPointToInterior(x, y, pad = 0) {
        const bounds = HAZARD_CONFIG.chamberStructures.interiorBounds;
        let cx = Math.max(bounds.minX + pad, Math.min(bounds.maxX - pad, x));
        let cy = Math.max(bounds.minY + pad, Math.min(bounds.maxY - pad, y));

        for (const rect of HAZARD_CONFIG.chamberStructures.fixedObstacles) {
            const minX = rect.x - pad;
            const maxX = rect.x + rect.w + pad;
            const minY = rect.y - pad;
            const maxY = rect.y + rect.h + pad;
            if (cx > minX && cx < maxX && cy > minY && cy < maxY) {
                const distances = [
                    { axis: 'x', val: minX, d: Math.abs(cx - minX) },
                    { axis: 'x', val: maxX, d: Math.abs(maxX - cx) },
                    { axis: 'y', val: minY, d: Math.abs(cy - minY) },
                    { axis: 'y', val: maxY, d: Math.abs(maxY - cy) },
                ];
                distances.sort((a, b) => a.d - b.d);
                if (distances[0].axis === 'x') cx = distances[0].val;
                else cy = distances[0].val;
            }
        }
        return { x: cx, y: cy };
    }

    /**
     * Advances water cycle, coil trajectories, moving clockwork obstacles, cooldowns, and sparks using dt.
     * @param {number} dt
     * @param {ReturnType<import('./pantograph.js').PantographEngine['getRenderState']> | null} pantographState
     * @returns {{
     *   waterWarned: boolean,
     *   coilWarned: boolean,
     *   obstacleWarned: boolean,
     *   warnedObstacleType: string | null,
     *   collision: { hit: boolean, x: number, y: number, sourceType?: string, sourceLabel?: string } | null,
     * }}
     */
    update(dt, pantographState) {
        const events = {
            waterWarned: false,
            waterSplashed: false,
            coilWarned: false,
            obstacleWarned: false,
            warnedObstacleType: null,
            tierEscalated: false,
            collision: null,
        };

        if (!this.enabled) {
            return events;
        }

        this.elapsedTime += dt;

        if (this.levelNumber === 5) {
            const escCfg = HAZARD_CONFIG.level5Escalation;
            const prevTier = this.escalationTier;
            const ramp = Math.min(1, this.elapsedTime / Math.max(1, escCfg.rampDurationSeconds));
            this.escalationMultiplier = 1 + (escCfg.maxSpeedMultiplier - 1) * smoothstep(ramp);
            let tier = 0;
            for (let i = 0; i < escCfg.tierThresholds.length; i++) {
                if (this.elapsedTime >= escCfg.tierThresholds[i]) {
                    tier = i;
                }
            }
            this.escalationTier = tier;
            this.escalationLabel = escCfg.tierLabels[tier] ?? escCfg.tierLabels[0];
            events.tierEscalated = tier > prevTier;
        }

        const speedBoost = this.levelNumber === 5 ? this.escalationMultiplier : 1.0;
        const scaledDt = dt * this.hazardTimeScale * speedBoost;
        const waterBoost = this.levelNumber === 5 ? 1 + (speedBoost - 1) * 0.45 : 1.0;

        this.obstacleElapsedTime += scaledDt;
        this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
        this.recoveryStunRemaining = Math.max(0, this.recoveryStunRemaining - dt);
        this.shakeRemaining = Math.max(0, this.shakeRemaining - dt);
        this.blockedLeverFlash = Math.max(0, this.blockedLeverFlash - dt);

        this._updateSparks(dt);
        this._updateSplashes(dt);

        const prevInputSub = this.water.inputSubmerged;
        const prevLeversSub = this.water.leversSubmerged;
        const prevSubmergedIds = new Set(this.water.submergedNodeIds ?? []);
        events.waterWarned = this._updateWaterCycle(dt * this.waterTimeScale * waterBoost);

        const submergedNodeIds = [];
        if (pantographState && this.levelNumber >= 5 && this.water.levelRatio > 0.14) {
            for (const j of pantographState.joints ?? []) {
                if (j.id === 'anchor' || j.id === 'output') {
                    continue;
                }
                if (j.y >= this.water.waterY - 4) {
                    submergedNodeIds.push(j.id);
                    if (!prevSubmergedIds.has(j.id)) {
                        this._spawnWaterSplash(j.x, this.water.waterY, 4);
                    }
                }
            }
        }
        this.water.submergedNodeIds = submergedNodeIds;

        const inputSubmergedNow = Boolean(
            pantographState &&
                this.levelNumber >= 4 &&
                pantographState.input.y >= this.water.waterY - 4 &&
                this.water.levelRatio > 0.18
        );
        this.water.inputSubmerged = inputSubmergedNow;

        if (!prevLeversSub && this.water.leversSubmerged) {
            events.waterSplashed = true;
            for (const lv of HAZARD_CONFIG.levers) {
                this._spawnWaterSplash(lv.x, this.water.waterY, 5);
            }
        }
        if (!prevInputSub && inputSubmergedNow && pantographState) {
            events.waterSplashed = true;
            this._spawnWaterSplash(pantographState.input.x, this.water.waterY, 10);
        }

        if (
            this.levelNumber === 5 &&
            (this.water.phase === WaterPhase.RISING || this.water.phase === WaterPhase.HIGH_WATER)
        ) {
            this._waterBubbleTimer += dt;
            if (this._waterBubbleTimer >= 0.24) {
                this._waterBubbleTimer = 0;
                const bx = 180 + ((Math.sin(this.elapsedTime * 7.3) * 0.5 + 0.5) * 900);
                this._spawnWaterSplash(bx, this.water.waterY + 2, 4);
            }
        }

        events.coilWarned = this._updateCoils(scaledDt);

        const obsWarning = this._updateObstacles(scaledDt);
        events.obstacleWarned = obsWarning.warned;
        events.warnedObstacleType = obsWarning.type;

        if (
            pantographState &&
            this.elapsedTime >= HAZARD_CONFIG.startupGraceSeconds &&
            this.collisionCooldown <= 0
        ) {
            events.collision = this._checkPantographCollision(pantographState);
        }

        return events;
    }

    /**
     * Dynamically scales obstacle, coil, and flood speed between Finale sections cleanly without phase jumps.
     * @param {number} timeScale
     * @param {number} [waterScale=1.0]
     */
    setHazardTimeScale(timeScale = 1.0, waterScale = 1.0) {
        if (Number.isFinite(timeScale)) {
            this.hazardTimeScale = Math.max(0.6, Math.min(1.5, timeScale));
        }
        if (Number.isFinite(waterScale)) {
            this.waterTimeScale = Math.max(0.75, Math.min(1.4, waterScale));
        }
    }

    /**
     * Emits golden clockwork sparks at (x, y) for stage transitions or completion celebration.
     * @param {number} x
     * @param {number} y
     * @param {number} [count=22]
     */
    spawnCelebrationBurst(x, y, count = 22) {
        this._spawnImpactSparks(x, y, count);
    }

    /**
     * Updates delta-time water cycle (standard fixed cadence for Levels 2-4,
     * modulated rotating surge profiles for Level 5 Extreme Survival).
     * @param {number} dt
     * @returns {boolean} True if WARNING phase started this step.
     */
    _updateWaterCycle(dt) {
        const cfg = this._waterProfile ?? HAZARD_CONFIG.waterCycle;
        const prevPhase = this.water.phase;
        const prevSubmergedIds = this.water.submergedNodeIds ?? [];
        const prevInputSub = this.water.inputSubmerged;

        let env = cfg;
        let period = cfg.periodSeconds;
        let peakScale = 1.0;
        let surgeLabel = '';

        if (Array.isArray(cfg.surgeProfiles) && cfg.surgeProfiles.length > 0) {
            this.waterCycleTime += dt;
            while (true) {
                env = cfg.surgeProfiles[this._waterCycleIndex % cfg.surgeProfiles.length];
                period =
                    env.safeDuration +
                    env.warningDuration +
                    env.risingDuration +
                    env.highWaterDuration +
                    env.recedingDuration;
                if (this.waterCycleTime < period) {
                    break;
                }
                this.waterCycleTime -= period;
                this._waterCycleIndex = (this._waterCycleIndex + 1) % cfg.surgeProfiles.length;
            }
            peakScale = env.peakRatio ?? 1.0;
            surgeLabel = env.label ?? 'Extreme Surge';
        } else {
            this.waterCycleTime = (this.waterCycleTime + dt) % cfg.periodSeconds;
        }

        const t = this.waterCycleTime;
        const tWarn = env.safeDuration;
        const tRise = tWarn + env.warningDuration;
        const tHigh = tRise + env.risingDuration;
        const tRecede = tHigh + env.highWaterDuration;

        let phase = WaterPhase.SAFE;
        let levelRatio = 0;
        let countdownSeconds = 0;
        let countdownLabel = '';

        if (t < tWarn) {
            phase = WaterPhase.SAFE;
            levelRatio = 0;
            countdownSeconds = tRise - t;
            countdownLabel = `Rise in ${countdownSeconds.toFixed(1)}s`;
        } else if (t < tRise) {
            phase = WaterPhase.WARNING;
            levelRatio = 0;
            countdownSeconds = tRise - t;
            countdownLabel = surgeLabel
                ? `${surgeLabel} ${countdownSeconds.toFixed(1)}s`
                : `Warning ${countdownSeconds.toFixed(1)}s`;
        } else if (t < tHigh) {
            phase = WaterPhase.RISING;
            levelRatio = smoothstep((t - tRise) / env.risingDuration) * peakScale;
            countdownSeconds = tHigh - t;
            countdownLabel = `Rising ${countdownSeconds.toFixed(1)}s`;
        } else if (t < tRecede) {
            phase = WaterPhase.HIGH_WATER;
            levelRatio = peakScale;
            countdownSeconds = tRecede - t;
            countdownLabel = `Drain in ${countdownSeconds.toFixed(1)}s`;
        } else {
            phase = WaterPhase.RECEDING;
            levelRatio = (1 - smoothstep((t - tRecede) / env.recedingDuration)) * peakScale;
            countdownSeconds = period - t;
            countdownLabel = `Draining ${countdownSeconds.toFixed(1)}s`;
        }

        const peakY = cfg.surgePeakWaterY ?? cfg.highWaterY;
        const waterY = cfg.lowWaterY + (peakY - cfg.lowWaterY) * levelRatio;
        this.water = {
            phase,
            levelRatio,
            levelPercent: Math.round(levelRatio * 100),
            waterY,
            leversSubmerged: waterY <= cfg.leverSubmergeY,
            inputSubmerged: prevInputSub,
            submergedNodeIds: prevSubmergedIds,
            surgeLabel,
            isExtreme: Boolean(cfg.surgeProfiles),
            countdownSeconds,
            countdownLabel,
        };

        return prevPhase !== WaterPhase.WARNING && phase === WaterPhase.WARNING;
    }

    /**
     * Updates slipping mainspring coils along linear, curved arc, figure-8, or orbital tracks.
     * @param {number} dt
     * @returns {boolean} True if any coil entered WARNING this step.
     */
    _updateCoils(dt) {
        if (this.elapsedTime < HAZARD_CONFIG.startupGraceSeconds) {
            for (const coil of this.coils) {
                const rest = this._evaluateCoilPoint(coil, 0, 0);
                coil.x = rest.x;
                coil.y = rest.y;
                coil.state = CoilState.RESTING;
                coil.isDangerous = false;
                coil.warningPulse = 0;
            }
            return false;
        }

        let anyWarned = false;

        for (const coil of this.coils) {
            coil.localActiveTime = (coil.localActiveTime ?? 0) + dt;
            const activeTime = coil.localActiveTime;
            const prevState = coil.state;
            const halfCycle = coil.cycleSeconds * 0.5;
            const localT = (activeTime + coil.initialOffset) % coil.cycleSeconds;
            const forward = localT < halfCycle;
            const subT = forward ? localT : localT - halfCycle;

            const idleTime = Math.max(0.4, halfCycle * 0.2);
            const warnEnd = idleTime + coil.warningDuration;

            let progress = forward ? 0 : 1;
            let state = CoilState.RESTING;
            let isDangerous = false;

            if (subT < idleTime) {
                state = CoilState.RESTING;
                progress = forward ? 0 : 1;
            } else if (subT < warnEnd) {
                state = CoilState.WARNING;
                progress = forward ? 0 : 1;
                coil.warningPulse = (subT - idleTime) / coil.warningDuration;
            } else {
                state = CoilState.SLIPPING;
                isDangerous = true;
                const moveSpan = Math.max(0.2, halfCycle - warnEnd);
                const frac = smoothstep((subT - warnEnd) / moveSpan);
                progress = forward ? frac : 1 - frac;
                coil.angle += dt * (forward ? 9.5 : -9.5);
            }

            const jitter =
                state === CoilState.WARNING ? Math.sin(activeTime * 42) * 2.5 : 0;

            const pt = this._evaluateCoilPoint(coil, progress, localT / coil.cycleSeconds);
            const clamped = this._clampPointToInterior(pt.x + jitter, pt.y, coil.radius);
            coil.x = clamped.x;
            coil.y = clamped.y;
            coil.state = state;
            coil.isDangerous = isDangerous;

            if (prevState !== CoilState.WARNING && state === CoilState.WARNING) {
                anyWarned = true;
            }
        }

        return anyWarned;
    }

    _evaluateCoilPoint(coil, progress, cycleFrac) {
        const pattern = coil.pattern ?? 'linear';
        if (pattern === 'arc') {
            const bow = Math.sin(progress * Math.PI);
            return {
                x: coil.start.x + (coil.end.x - coil.start.x) * progress + (coil.bowX ?? 0) * bow,
                y: coil.start.y + (coil.end.y - coil.start.y) * progress + (coil.bowY ?? 0) * bow,
            };
        }
        if (pattern === 'figure_eight' && coil.center) {
            const theta = progress * Math.PI;
            return {
                x: coil.center.x + Math.sin(theta * 2) * (coil.rx ?? 95) * 0.5 + Math.cos(theta) * (coil.rx ?? 95) * 0.5,
                y: coil.center.y + Math.sin(theta * 2) * (coil.ry ?? 60),
            };
        }
        if (pattern === 'orbital' && coil.center) {
            const theta = cycleFrac * Math.PI * 2;
            return {
                x: coil.center.x + Math.cos(theta) * (coil.rx ?? 120),
                y: coil.center.y + Math.sin(theta) * (coil.ry ?? 22),
            };
        }
        return {
            x: coil.start.x + (coil.end.x - coil.start.x) * progress,
            y: coil.start.y + (coil.end.y - coil.start.y) * progress,
        };
    }

    /**
     * Updates all Level 3-5 moving clockwork obstacles cleanly via type-keyed handlers.
     * @param {number} dt
     * @returns {{ warned: boolean, type: string | null }}
     */
    _updateObstacles(dt) {
        if (!this.obstacles || this.obstacles.length === 0) {
            return { warned: false, type: null };
        }

        const handlers = {
            [ObstacleType.GEAR_BARRIER]: (obs, activeTime) => this._updateGearBarrier(obs, activeTime, dt),
            [ObstacleType.SLIDING_BLOCK]: (obs, activeTime) =>
                this._updateReciprocatingBox(obs, activeTime, obs.slideDuration ?? 1.2),
            [ObstacleType.MOVING_PLATFORM]: (obs, activeTime) =>
                this._updateReciprocatingBox(obs, activeTime, obs.travelDuration ?? obs.slideDuration ?? 1.2),
            [ObstacleType.PENDULUM_HAMMER]: (obs, activeTime) => this._updatePendulumHammer(obs, activeTime),
            [ObstacleType.CLOCKWORK_ARM]: (obs, activeTime) => this._updateClockworkArm(obs, activeTime),
        };

        let warned = false;
        let warnedType = null;

        for (const obs of this.obstacles) {
            const delay = obs.activationDelay ?? HAZARD_CONFIG.startupGraceSeconds;
            if (this.elapsedTime < delay) {
                obs.state = ObstacleState.RESTING;
                obs.isDangerous = false;
                obs.warningPulse = 0;
                obs.activationCountdown = delay - this.elapsedTime;
                continue;
            }

            obs.activationCountdown = 0;
            obs.localActiveTime = (obs.localActiveTime ?? 0) + dt;
            const prevState = obs.state;
            const activeTime = obs.localActiveTime;
            const handler = handlers[obs.type];
            if (handler) {
                handler(obs, activeTime);
            }

            if (prevState !== ObstacleState.WARNING && obs.state === ObstacleState.WARNING) {
                warned = true;
                warnedType = obs.type;
            }
        }

        return { warned, type: warnedType };
    }

    _updateGearBarrier(obs, activeTime, dt) {
        const period = obs.safeDuration + obs.warningDuration + obs.activeDuration;
        const localT = (activeTime + obs.initialOffset) % period;
        const warnEnd = obs.safeDuration + obs.warningDuration;

        if (localT < obs.safeDuration) {
            obs.state = ObstacleState.RESTING;
            obs.isDangerous = false;
            obs.warningPulse = 0;
            obs.angle += dt * obs.angularSpeed * 0.25;
        } else if (localT < warnEnd) {
            obs.state = ObstacleState.WARNING;
            obs.isDangerous = false;
            obs.warningPulse = (localT - obs.safeDuration) / obs.warningDuration;
            obs.angle += dt * obs.angularSpeed * 0.55;
        } else {
            obs.state = ObstacleState.ACTIVE;
            obs.isDangerous = true;
            obs.warningPulse = 1;
            obs.angle += dt * obs.angularSpeed;
        }
    }

    _updateReciprocatingBox(obs, activeTime, moveDuration) {
        const halfCycle = obs.dwellDuration + obs.warningDuration + moveDuration;
        const cycle = halfCycle * 2;
        const localT = (activeTime + obs.initialOffset) % cycle;
        const forward = localT < halfCycle;
        const subT = forward ? localT : localT - halfCycle;
        const warnEnd = obs.dwellDuration + obs.warningDuration;

        let progress = forward ? 0 : 1;
        let jitter = 0;

        if (subT < obs.dwellDuration) {
            obs.state = ObstacleState.RESTING;
            obs.isDangerous = false;
            obs.warningPulse = 0;
        } else if (subT < warnEnd) {
            obs.state = ObstacleState.WARNING;
            obs.isDangerous = false;
            obs.warningPulse = (subT - obs.dwellDuration) / obs.warningDuration;
            jitter = Math.sin(activeTime * 46) * 2.2;
        } else {
            obs.state = ObstacleState.ACTIVE;
            obs.isDangerous = true;
            obs.warningPulse = 1;
            const frac = smoothstep((subT - warnEnd) / Math.max(0.15, moveDuration));
            progress = forward ? frac : 1 - frac;
        }

        const rawX = obs.start.x + (obs.end.x - obs.start.x) * progress + jitter;
        const rawY = obs.start.y + (obs.end.y - obs.start.y) * progress;
        const bounds = HAZARD_CONFIG.chamberStructures.interiorBounds;
        const halfW = obs.width * 0.5;
        const halfH = obs.height * 0.5;
        obs.x = Math.max(bounds.minX + halfW, Math.min(bounds.maxX - halfW, rawX));
        obs.y = Math.max(bounds.minY + halfH, Math.min(bounds.maxY - halfH, rawY));
    }

    _updatePendulumHammer(obs, activeTime) {
        const halfCycle = obs.dwellDuration + obs.warningDuration + obs.swingDuration;
        const cycle = halfCycle * 2;
        const localT = (activeTime + obs.initialOffset) % cycle;
        const forward = localT < halfCycle;
        const subT = forward ? localT : localT - halfCycle;
        const warnEnd = obs.dwellDuration + obs.warningDuration;

        let progress = forward ? 0 : 1;
        let angleJitter = 0;

        if (subT < obs.dwellDuration) {
            obs.state = ObstacleState.RESTING;
            obs.isDangerous = false;
            obs.warningPulse = 0;
        } else if (subT < warnEnd) {
            obs.state = ObstacleState.WARNING;
            obs.isDangerous = false;
            obs.warningPulse = (subT - obs.dwellDuration) / obs.warningDuration;
            angleJitter = Math.sin(activeTime * 44) * 0.028;
        } else {
            obs.state = ObstacleState.ACTIVE;
            obs.isDangerous = true;
            obs.warningPulse = 1;
            const frac = smoothstep((subT - warnEnd) / Math.max(0.15, obs.swingDuration));
            progress = forward ? frac : 1 - frac;
        }

        obs.angle = obs.minAngle + (obs.maxAngle - obs.minAngle) * progress + angleJitter;
        const clampedHead = this._clampPointToInterior(
            obs.pivot.x + Math.cos(obs.angle) * obs.length,
            obs.pivot.y + Math.sin(obs.angle) * obs.length,
            obs.headRadius
        );
        obs.headX = clampedHead.x;
        obs.headY = clampedHead.y;
    }

    _updateClockworkArm(obs, activeTime) {
        const period = obs.safeDuration + obs.warningDuration + obs.activeDuration;
        const localT = (activeTime + obs.initialOffset) % period;
        const warnEnd = obs.safeDuration + obs.warningDuration;
        const restAngle = obs.restAngle ?? -Math.PI * 0.5;
        const dir = obs.sweepDirection ?? 1;

        if (localT < obs.safeDuration) {
            obs.state = ObstacleState.RESTING;
            obs.isDangerous = false;
            obs.warningPulse = 0;
            obs.angle = restAngle;
        } else if (localT < warnEnd) {
            obs.state = ObstacleState.WARNING;
            obs.isDangerous = false;
            obs.warningPulse = (localT - obs.safeDuration) / obs.warningDuration;
            obs.angle = restAngle + Math.sin(activeTime * 46) * 0.045;
        } else {
            obs.state = ObstacleState.ACTIVE;
            obs.isDangerous = true;
            obs.warningPulse = 1;
            const frac = (localT - warnEnd) / Math.max(0.2, obs.activeDuration);
            obs.angle = restAngle + dir * Math.PI * 2 * frac;
        }

        const armReach = obs.tipRadius ?? 10;
        const tip = this._clampPointToInterior(
            obs.pivot.x + Math.cos(obs.angle) * obs.length,
            obs.pivot.y + Math.sin(obs.angle) * obs.length,
            armReach
        );
        const tail = this._clampPointToInterior(
            obs.pivot.x - Math.cos(obs.angle) * (obs.tailLength ?? 0),
            obs.pivot.y - Math.sin(obs.angle) * (obs.tailLength ?? 0),
            armReach
        );
        obs.tipX = tip.x;
        obs.tipY = tip.y;
        obs.tailX = tail.x;
        obs.tailY = tail.y;
    }

    /**
     * Checks coils and moving clockwork obstacles against all movable pantograph
     * joints and linkage arms, recording at most one hit per cooldown window.
     * @param {ReturnType<import('./pantograph.js').PantographEngine['getRenderState']>} pantographState
     */
    _checkPantographCollision(pantographState) {
        const armRadiusPad = 7;
        const movableJoints = (pantographState.joints ?? []).filter((j) => j.id !== 'anchor');

        for (const coil of this.coils) {
            if (!coil.isDangerous) {
                continue;
            }
            const hitThreshold = coil.dangerRadius + armRadiusPad;
            const jointHit = movableJoints.some((j) => {
                const extra = j.role === 'input' ? 3 : 0;
                return Math.hypot(j.x - coil.x, j.y - coil.y) <= hitThreshold + extra;
            });
            const armHit =
                jointHit ||
                pantographState.arms.some(
                    (arm) => pointToSegmentDistance(coil, arm.from, arm.to) <= hitThreshold
                );

            if (armHit) {
                return this._registerImpact(coil.x, coil.y, 'coil', 'Mainspring Coil');
            }
        }

        for (const obs of this.obstacles) {
            if (!obs.isDangerous) {
                continue;
            }
            const impactPt = this._testObstacleCollision(obs, movableJoints, pantographState.arms, armRadiusPad);
            if (impactPt) {
                return this._registerImpact(impactPt.x, impactPt.y, obs.type, obs.label ?? 'Clockwork Hazard');
            }
        }

        return null;
    }

    _registerImpact(x, y, sourceType, sourceLabel) {
        this.collisionCooldown = HAZARD_CONFIG.collisionCooldownSeconds;
        this.recoveryStunRemaining = HAZARD_CONFIG.recoveryStunSeconds;
        this.shakeRemaining = HAZARD_CONFIG.screenShakeDuration;
        this.hazardHits++;
        this.scorePenalty += HAZARD_CONFIG.scorePenaltyPerHit;
        this.accuracyPenalty += HAZARD_CONFIG.accuracyPenaltyPerHit;
        this.lastImpact = { x, y, sourceType, sourceLabel };
        this._spawnImpactSparks(x, y, 20);
        this.impactRings.push({
            x,
            y,
            radius: 6,
            maxRadius: 68,
            life: 0.42,
            maxLife: 0.42,
        });
        return { hit: true, x, y, sourceType, sourceLabel };
    }

    _testObstacleCollision(obs, joints, arms, armPad) {
        if (obs.type === ObstacleType.GEAR_BARRIER) {
            for (const j of joints) {
                if (this._isPointInGearBarrier(obs, j, armPad)) {
                    return { x: j.x, y: j.y };
                }
            }
            for (const arm of arms) {
                for (let step = 0; step <= 6; step++) {
                    const t = step / 6;
                    const sample = {
                        x: arm.from.x + (arm.to.x - arm.from.x) * t,
                        y: arm.from.y + (arm.to.y - arm.from.y) * t,
                    };
                    if (this._isPointInGearBarrier(obs, sample, armPad)) {
                        return sample;
                    }
                }
            }
            return null;
        }

        if (obs.type === ObstacleType.SLIDING_BLOCK || obs.type === ObstacleType.MOVING_PLATFORM) {
            const minX = obs.x - obs.width * 0.5;
            const maxX = obs.x + obs.width * 0.5;
            const minY = obs.y - obs.height * 0.5;
            const maxY = obs.y + obs.height * 0.5;
            for (const j of joints) {
                if (j.x >= minX - armPad && j.x <= maxX + armPad && j.y >= minY - armPad && j.y <= maxY + armPad) {
                    return { x: obs.x, y: obs.y };
                }
            }
            for (const arm of arms) {
                if (segmentIntersectsAABB(arm.from, arm.to, minX, maxX, minY, maxY, armPad)) {
                    return { x: obs.x, y: obs.y };
                }
            }
            return null;
        }

        if (obs.type === ObstacleType.PENDULUM_HAMMER) {
            const headPt = { x: obs.headX, y: obs.headY };
            const headThreshold = obs.headRadius + armPad;
            const shaftThreshold = 5 + armPad;
            for (const j of joints) {
                if (
                    Math.hypot(j.x - headPt.x, j.y - headPt.y) <= headThreshold ||
                    pointToSegmentDistance(j, obs.pivot, headPt) <= shaftThreshold
                ) {
                    return headPt;
                }
            }
            for (const arm of arms) {
                if (
                    pointToSegmentDistance(headPt, arm.from, arm.to) <= headThreshold ||
                    segmentToSegmentDistance(arm.from, arm.to, obs.pivot, headPt) <= shaftThreshold
                ) {
                    return headPt;
                }
            }
            return null;
        }

        // CLOCKWORK_ARM
        const tipPt = { x: obs.tipX, y: obs.tipY };
        const tailPt = { x: obs.tailX, y: obs.tailY };
        const armThreshold = (obs.armRadius ?? 8) + armPad;
        const tipThreshold = (obs.tipRadius ?? 11) + armPad;

        for (const j of joints) {
            if (
                Math.hypot(j.x - tipPt.x, j.y - tipPt.y) <= tipThreshold ||
                pointToSegmentDistance(j, tailPt, tipPt) <= armThreshold
            ) {
                return { x: j.x, y: j.y };
            }
        }
        for (const arm of arms) {
            if (
                pointToSegmentDistance(tipPt, arm.from, arm.to) <= tipThreshold ||
                segmentToSegmentDistance(arm.from, arm.to, tailPt, tipPt) <= armThreshold
            ) {
                return tipPt;
            }
        }
        return null;
    }

    _isPointInGearBarrier(obs, pt, pad) {
        const dx = pt.x - obs.x;
        const dy = pt.y - obs.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= obs.hubRadius + pad) {
            return true;
        }
        const outerLimit = obs.outerRadius + obs.toothDepth + pad;
        const innerLimit = Math.max(0, obs.innerRimRadius - pad);
        if (dist < innerLimit || dist > outerLimit) {
            return false;
        }

        const theta = Math.atan2(dy, dx);
        const anglePad = dist > 1 ? Math.min(0.28, pad / dist) : 0.28;
        const limitAngle = obs.sectorHalfAngle + anglePad;

        return (
            wrapAngleDiff(theta, obs.angle) <= limitAngle ||
            wrapAngleDiff(theta, obs.angle + Math.PI) <= limitAngle
        );
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} count
     */
    _spawnImpactSparks(x, y, count) {
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
            const speed = 75 + (i % 5) * 35;
            this.sparks.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.45,
                maxLife: 0.45,
            });
        }
    }

    _updateSparks(dt) {
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i];
            s.life -= dt;
            if (s.life <= 0) {
                this.sparks.splice(i, 1);
                continue;
            }
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vy += 180 * dt;
        }
        for (let i = this.impactRings.length - 1; i >= 0; i--) {
            const r = this.impactRings[i];
            r.life -= dt;
            if (r.life <= 0) {
                this.impactRings.splice(i, 1);
                continue;
            }
            const t = 1 - r.life / r.maxLife;
            r.radius = 6 + (r.maxRadius - 6) * t;
        }
    }

    _spawnWaterSplash(x, y, count = 8) {
        this.waterRipples.push({
            x,
            y,
            radius: 4,
            maxRadius: 28 + count * 1.6,
            life: 0.65,
            maxLife: 0.65,
        });
        for (let i = 0; i < count; i++) {
            const spread = ((i / Math.max(1, count - 1)) - 0.5) * Math.PI * 0.78;
            const speed = 55 + (i % 4) * 28;
            this.splashes.push({
                x: x + (i % 3 - 1) * 4,
                y: y - 2,
                vx: Math.sin(spread) * speed,
                vy: -Math.cos(spread) * speed - 24,
                life: 0.52,
                maxLife: 0.52,
                size: 2.2 + (i % 3) * 0.9,
            });
        }
    }

    _updateSplashes(dt) {
        for (let i = this.splashes.length - 1; i >= 0; i--) {
            const d = this.splashes[i];
            d.life -= dt;
            if (d.life <= 0) {
                this.splashes.splice(i, 1);
                continue;
            }
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.vy += 260 * dt;
        }

        for (let i = this.waterRipples.length - 1; i >= 0; i--) {
            const r = this.waterRipples[i];
            r.life -= dt;
            if (r.life <= 0) {
                this.waterRipples.splice(i, 1);
                continue;
            }
            const t = 1 - r.life / r.maxLife;
            r.radius = 4 + (r.maxRadius - 4) * t;
        }
    }

    /**
     * Checks if pointer clicked one of the lower chamber control levers.
     * @param {number} x
     * @param {number} y
     * @returns {{ lever: typeof HAZARD_CONFIG.levers[number] | null, blocked: boolean }}
     */
    hitTestLever(x, y) {
        if (!this.enabled) {
            return { lever: null, blocked: false };
        }
        for (const lever of HAZARD_CONFIG.levers) {
            if (Math.hypot(x - lever.x, y - (lever.y - 16)) <= 24) {
                if (this.water.leversSubmerged) {
                    this.blockedLeverFlash = 0.65;
                    this._spawnWaterSplash(lever.x, this.water.waterY, 6);
                    return { lever, blocked: true };
                }
                return { lever, blocked: false };
            }
        }
        return { lever: null, blocked: false };
    }

    /**
     * Returns current subtle screen shake offset in logical pixels.
     * @returns {{ x: number, y: number }}
     */
    getScreenShakeOffset() {
        if (!this.enabled || this.shakeRemaining <= 0) {
            return { x: 0, y: 0 };
        }
        const ratio = this.shakeRemaining / HAZARD_CONFIG.screenShakeDuration;
        const mag = HAZARD_CONFIG.screenShakeMagnitude * ratio;
        return {
            x: Math.sin(this.elapsedTime * 72) * mag,
            y: Math.cos(this.elapsedTime * 64) * mag * 0.7,
        };
    }

    getRenderState() {
        return {
            enabled: this.enabled,
            levelNumber: this.levelNumber,
            challengeIndex: this.challengeIndex,
            inStartupGrace: this.elapsedTime < HAZARD_CONFIG.startupGraceSeconds,
            water: this.water,
            coils: this.coils,
            obstacles: this.obstacles,
            sparks: this.sparks,
            impactRings: this.impactRings,
            splashes: this.splashes,
            waterRipples: this.waterRipples,
            collisionCooldown: this.collisionCooldown,
            recoveryStunRemaining: this.recoveryStunRemaining,
            hazardHits: this.hazardHits,
            maxHazardHits: this.maxHazardHits,
            blockedLeverFlash: this.blockedLeverFlash,
            lastImpact: this.lastImpact,
            escalationTier: this.escalationTier,
            escalationMultiplier: this.escalationMultiplier,
            escalationLabel: this.escalationLabel,
            shakeOffset: this.getScreenShakeOffset(),
        };
    }
}
