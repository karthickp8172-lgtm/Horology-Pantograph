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
 * Manages Level 2 environmental hazards:
 * 1) 10-second repeating rising-water cycle submerging lower control levers.
 * 2) Animated slipping mainspring coils with warning animations & cooldowns.
 * Completely inactive in Level 1.
 */
export class HazardSystem {
    constructor() {
        this.enabled = false;
        this.levelNumber = 2;
        this.elapsedTime = 0;
        this.waterCycleTime = 0;
        this._waterProfile = HAZARD_CONFIG.waterCycle;

        this.water = {
            phase: WaterPhase.SAFE,
            levelRatio: 0,
            levelPercent: 0,
            waterY: HAZARD_CONFIG.waterCycle.lowWaterY,
            leversSubmerged: false,
            countdownSeconds: 6.0,
            countdownLabel: 'Rise in 6.0s',
        };

        /** @type {Array<{ id: string, x: number, y: number, angle: number, start: { x: number, y: number }, end: { x: number, y: number }, radius: number, dangerRadius: number, cycleSeconds: number, warningDuration: number, initialOffset: number, state: string, isDangerous: boolean, warningPulse: number }>} */
        this.coils = [];

        /** @type {Array<{ x: number, y: number, vx: number, vy: number, life: number, maxLife: number }>} */
        this.sparks = [];

        this.collisionCooldown = 0;
        this.recoveryStunRemaining = 0;
        this.shakeRemaining = 0;
        this.hazardHits = 0;
        this.scorePenalty = 0;
        this.accuracyPenalty = 0;
        this.blockedLeverFlash = 0;

        this.reset(false, 2);
    }

    /**
     * Resets all hazard timers, water phase, coil positions, and penalties.
     * Supports Level 2 and Level 3 difficulty profiles without duplicating hazard code.
     * @param {boolean} enabled True when running Level 2 or Level 3.
     * @param {number} [levelNumber=2]
     */
    reset(enabled, levelNumber = 2) {
        this.enabled = Boolean(enabled);
        this.levelNumber = levelNumber;
        this._waterProfile =
            levelNumber === 3 ? HAZARD_CONFIG.level3WaterCycle : HAZARD_CONFIG.waterCycle;
        const coilConfigs =
            levelNumber === 3 ? HAZARD_CONFIG.level3Coils : HAZARD_CONFIG.coils;

        this.elapsedTime = 0;
        this.waterCycleTime = 0;
        this.collisionCooldown = 0;
        this.recoveryStunRemaining = 0;
        this.shakeRemaining = 0;
        this.hazardHits = 0;
        this.scorePenalty = 0;
        this.accuracyPenalty = 0;
        this.blockedLeverFlash = 0;
        this.sparks = [];

        const riseStart =
            this._waterProfile.safeDuration + this._waterProfile.warningDuration;
        this.water = {
            phase: WaterPhase.SAFE,
            levelRatio: 0,
            levelPercent: 0,
            waterY: this._waterProfile.lowWaterY,
            leversSubmerged: false,
            countdownSeconds: riseStart,
            countdownLabel: `Rise in ${riseStart.toFixed(1)}s`,
        };

        this.coils = coilConfigs.map((cfg) => ({
            id: cfg.id,
            x: cfg.start.x,
            y: cfg.start.y,
            angle: 0,
            start: { ...cfg.start },
            end: { ...cfg.end },
            radius: cfg.radius,
            dangerRadius: cfg.dangerRadius,
            cycleSeconds: cfg.cycleSeconds,
            warningDuration: cfg.warningDuration,
            initialOffset: cfg.initialOffset,
            state: CoilState.RESTING,
            isDangerous: false,
            warningPulse: 0,
        }));
    }

    /**
     * Advances water cycle, coil trajectories, cooldowns, and particles using delta time.
     * @param {number} dt
     * @param {ReturnType<import('./pantograph.js').PantographEngine['getRenderState']> | null} pantographState
     * @returns {{
     *   waterWarned: boolean,
     *   coilWarned: boolean,
     *   collision: { hit: boolean, x: number, y: number } | null,
     * }}
     */
    update(dt, pantographState) {
        const events = {
            waterWarned: false,
            coilWarned: false,
            collision: null,
        };

        if (!this.enabled) {
            return events;
        }

        this.elapsedTime += dt;
        this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
        this.recoveryStunRemaining = Math.max(0, this.recoveryStunRemaining - dt);
        this.shakeRemaining = Math.max(0, this.shakeRemaining - dt);
        this.blockedLeverFlash = Math.max(0, this.blockedLeverFlash - dt);

        this._updateSparks(dt);
        events.waterWarned = this._updateWaterCycle(dt);
        events.coilWarned = this._updateCoils(dt);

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
     * Exact 10-second delta-time water cycle:
     * SAFE (4s) -> WARNING (2s) -> RISING (1.5s) -> HIGH_WATER (1.5s) -> RECEDING (1s).
     * @param {number} dt
     * @returns {boolean} True if WARNING phase started this step.
     */
    _updateWaterCycle(dt) {
        const cfg = this._waterProfile ?? HAZARD_CONFIG.waterCycle;
        const prevPhase = this.water.phase;

        this.waterCycleTime = (this.waterCycleTime + dt) % cfg.periodSeconds;
        const t = this.waterCycleTime;

        const tWarn = cfg.safeDuration;
        const tRise = tWarn + cfg.warningDuration;
        const tHigh = tRise + cfg.risingDuration;
        const tRecede = tHigh + cfg.highWaterDuration;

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
            countdownLabel = `Warning ${countdownSeconds.toFixed(1)}s`;
        } else if (t < tHigh) {
            phase = WaterPhase.RISING;
            levelRatio = smoothstep((t - tRise) / cfg.risingDuration);
            countdownSeconds = tHigh - t;
            countdownLabel = `Rising ${countdownSeconds.toFixed(1)}s`;
        } else if (t < tRecede) {
            phase = WaterPhase.HIGH_WATER;
            levelRatio = 1;
            countdownSeconds = tRecede - t;
            countdownLabel = `Drain in ${countdownSeconds.toFixed(1)}s`;
        } else {
            phase = WaterPhase.RECEDING;
            levelRatio = 1 - smoothstep((t - tRecede) / cfg.recedingDuration);
            countdownSeconds = cfg.periodSeconds - t;
            countdownLabel = `Draining ${countdownSeconds.toFixed(1)}s`;
        }

        const waterY = cfg.lowWaterY + (cfg.highWaterY - cfg.lowWaterY) * levelRatio;
        this.water = {
            phase,
            levelRatio,
            levelPercent: Math.round(levelRatio * 100),
            waterY,
            leversSubmerged: waterY <= cfg.leverSubmergeY,
            countdownSeconds,
            countdownLabel,
        };

        return prevPhase !== WaterPhase.WARNING && phase === WaterPhase.WARNING;
    }

    /**
     * Updates slipping mainspring coils along predefined linear tracks.
     * @param {number} dt
     * @returns {boolean} True if any coil entered WARNING this step.
     */
    _updateCoils(dt) {
        if (this.elapsedTime < HAZARD_CONFIG.startupGraceSeconds) {
            for (const coil of this.coils) {
                coil.x = coil.start.x;
                coil.y = coil.start.y;
                coil.state = CoilState.RESTING;
                coil.isDangerous = false;
                coil.warningPulse = 0;
            }
            return false;
        }

        let anyWarned = false;
        const activeTime = this.elapsedTime - HAZARD_CONFIG.startupGraceSeconds;

        for (const coil of this.coils) {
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

            coil.x = coil.start.x + (coil.end.x - coil.start.x) * progress + jitter;
            coil.y = coil.start.y + (coil.end.y - coil.start.y) * progress;
            coil.state = state;
            coil.isDangerous = isDangerous;

            if (prevState !== CoilState.WARNING && state === CoilState.WARNING) {
                anyWarned = true;
            }
        }

        return anyWarned;
    }

    /**
     * Checks coil danger radii against input, output, and pantograph linkage arms.
     * @param {ReturnType<import('./pantograph.js').PantographEngine['getRenderState']>} pantographState
     */
    _checkPantographCollision(pantographState) {
        const armRadiusPad = 7;

        for (const coil of this.coils) {
            if (!coil.isDangerous) {
                continue;
            }

            const hitThreshold = coil.dangerRadius + armRadiusPad;
            let hit = false;

            if (
                Math.hypot(pantographState.input.x - coil.x, pantographState.input.y - coil.y) <=
                    hitThreshold + 3 ||
                Math.hypot(pantographState.output.x - coil.x, pantographState.output.y - coil.y) <=
                    hitThreshold
            ) {
                hit = true;
            }

            if (!hit) {
                for (const arm of pantographState.arms) {
                    if (pointToSegmentDistance(coil, arm.from, arm.to) <= hitThreshold) {
                        hit = true;
                        break;
                    }
                }
            }

            if (hit) {
                this.collisionCooldown = HAZARD_CONFIG.collisionCooldownSeconds;
                this.recoveryStunRemaining = HAZARD_CONFIG.recoveryStunSeconds;
                this.shakeRemaining = HAZARD_CONFIG.screenShakeDuration;
                this.hazardHits++;
                this.scorePenalty += HAZARD_CONFIG.scorePenaltyPerHit;
                this.accuracyPenalty += HAZARD_CONFIG.accuracyPenaltyPerHit;
                this._spawnImpactSparks(coil.x, coil.y, 16);
                return { hit: true, x: coil.x, y: coil.y };
            }
        }

        return null;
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
            inStartupGrace: this.elapsedTime < HAZARD_CONFIG.startupGraceSeconds,
            water: this.water,
            coils: this.coils,
            sparks: this.sparks,
            collisionCooldown: this.collisionCooldown,
            recoveryStunRemaining: this.recoveryStunRemaining,
            hazardHits: this.hazardHits,
            maxHazardHits: HAZARD_CONFIG.maxHazardHits,
            blockedLeverFlash: this.blockedLeverFlash,
            shakeOffset: this.getScreenShakeOffset(),
        };
    }
}
