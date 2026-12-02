import { GAME_CONFIG, HAZARD_CONFIG, PALETTE, WATCH_LAYOUT } from './config.js';
import {
    CoilState,
    evaluateCoilTrackPoint,
    ObstacleState,
    ObstacleType,
    WaterPhase,
} from './hazards.js';
import { GameState } from './state.js';

const GEAR_TONES = Object.freeze({
    brass: { light: '#ebca7a', mid: '#ba893c', dark: '#6d4b1d', rim: '#f7dfa2' },
    gold: { light: '#f6dc95', mid: '#ce9c49', dark: '#7c551f', rim: '#fff0c2' },
    bronze: { light: '#b5844c', mid: '#7e542a', dark: '#462c14', rim: '#d9aa6e' },
    copper: { light: '#c97c4b', mid: '#8e4d28', dark: '#4f2712', rim: '#e6a578' },
});

/**
 * Renders the antique brass pocketwatch interior, animated clockwork,
 * subtle lighting, and input readiness feedback on a DPR-scaled Canvas.
 */
export class Renderer {
    /**
     * @param {HTMLCanvasElement} canvas
     */
    constructor(canvas) {
        this.canvas = canvas;
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not initialize 2D canvas context.');
        }
        this.ctx = context;

        this.logicalWidth = GAME_CONFIG.logicalWidth;
        this.logicalHeight = GAME_CONFIG.logicalHeight;
        this.dpr = 1;

        this._staticLayer = null;
        this._risingChamberStaticLayer = null;
        this._coilworksStaticLayer = null;
        this._orreryStaticLayer = null;
        this._grandHorologyStaticLayer = null;
        this._vignetteLayer = null;
        this._motes = this._createDustMotes(26);
        this.resize();
    }

    /**
     * Releases cached offscreen canvases to free GPU/bitmap memory cleanly.
     */
    destroy() {
        this._staticLayer = null;
        this._risingChamberStaticLayer = null;
        this._coilworksStaticLayer = null;
        this._orreryStaticLayer = null;
        this._grandHorologyStaticLayer = null;
        this._vignetteLayer = null;
    }

    /**
     * Adjusts canvas backing store size for current CSS layout and DPR.
     */
    resize() {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, GAME_CONFIG.maxDevicePixelRatio);
        this.dpr = dpr;

        const targetWidth = Math.max(1, Math.round(rect.width * dpr));
        const targetHeight = Math.max(1, Math.round(rect.height * dpr));

        if (this.canvas.width !== targetWidth || this.canvas.height !== targetHeight) {
            this.canvas.width = targetWidth;
            this.canvas.height = targetHeight;
        }
    }

    /**
     * @param {number} count
     */
    _createDustMotes(count) {
        const motes = [];
        for (let i = 0; i < count; i++) {
            const seed = (i + 1) * 1.6180339;
            motes.push({
                x: ((seed * 397) % 1) * this.logicalWidth,
                y: ((seed * 613) % 1) * this.logicalHeight,
                radius: 0.9 + ((seed * 19) % 1.8),
                speedY: -4 - ((seed * 11) % 6),
                driftPhase: seed * Math.PI * 2,
                alpha: 0.14 + ((seed * 7) % 0.25),
            });
        }
        return motes;
    }

    /**
     * Lazily builds the static pocketwatch background, case, and engraved plates
     * into an offscreen canvas so per-frame rendering stays fast on all devices.
     * @returns {HTMLCanvasElement}
     */
    _getStaticLayer() {
        if (this._staticLayer) {
            return this._staticLayer;
        }

        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return offscreen;
        }

        this._drawWorkshopBackdrop(ctx);
        this._drawWatchCrownAndBow(ctx);
        this._drawWatchCaseAndBezel(ctx);
        this._drawMovementPlate(ctx);
        this._drawChapterRing(ctx);

        this._staticLayer = offscreen;
        return offscreen;
    }

    /**
     * Main render entry called once per animation frame.
     * @param {{
     *   clockTime: number,
     *   ambientTime: number,
     *   state: string,
     *   cameraOffset: { x: number, y: number },
     *   pointer: { x: number, y: number, isDown: boolean, isInside: boolean }
     * }} viewState
     */
    render(viewState) {
        const ctx = this.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = PALETTE.bgOuter;
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        const scale = Math.min(
            this.canvas.width / this.logicalWidth,
            this.canvas.height / this.logicalHeight
        );
        const offsetX = (this.canvas.width - this.logicalWidth * scale) * 0.5;
        const offsetY = (this.canvas.height - this.logicalHeight * scale) * 0.5;

        const shake = viewState.hazards?.enabled
            ? viewState.hazards.shakeOffset
            : { x: 0, y: 0 };

        ctx.setTransform(
            scale,
            0,
            0,
            scale,
            offsetX + shake.x * scale,
            offsetY + shake.y * scale
        );

        if (viewState.theme === 'grand_horology') {
            this._renderGrandHorologyEnvironment(ctx, viewState);
        } else if (viewState.theme === 'flooded_orrery') {
            this._renderFloodedOrreryEnvironment(ctx, viewState);
        } else if (viewState.theme === 'coilworks_labyrinth') {
            this._renderCoilworksLabyrinthEnvironment(ctx, viewState);
        } else if (viewState.theme === 'rising_chamber') {
            this._renderRisingChamberEnvironment(ctx, viewState);
        } else {
            this._renderPocketwatchEnvironment(ctx, viewState);
        }

        if (
            viewState.tracing &&
            viewState.state !== GameState.MENU &&
            viewState.state !== GameState.LOADING
        ) {
            this._drawBlueprintAndTracing(ctx, viewState.tracing, viewState.ambientTime);
        }

        if (
            viewState.pantograph &&
            viewState.state !== GameState.MENU &&
            viewState.state !== GameState.LOADING
        ) {
            this._drawPantograph(
                ctx,
                viewState.pantograph,
                viewState.ambientTime,
                Boolean(viewState.tracing?.drawingActive),
                viewState.hazards,
                Boolean(viewState.tracing?.excessiveDeviationActive)
            );
        }

        if (
            viewState.hazards?.enabled &&
            viewState.state !== GameState.MENU &&
            viewState.state !== GameState.LOADING
        ) {
            this._drawClockworkObstacles(ctx, viewState.hazards, viewState.ambientTime);
            this._drawMainspringCoils(ctx, viewState.hazards, viewState.ambientTime);
            this._drawChamberWater(ctx, viewState.hazards, viewState.ambientTime);
        }

        if (viewState.isGrandFinaleVictory && viewState.state === GameState.LEVEL_COMPLETE) {
            this._drawGrandFinaleCelebration(ctx, viewState);
        }

        if (viewState.sectionNotice && viewState.state === GameState.PLAYING) {
            this._drawSectionNotice(ctx, viewState.sectionNotice);
        }

        if (viewState.state === GameState.PLAYING && viewState.pointer.isInside) {
            this._drawPointerReticle(ctx, viewState.pointer);
        }
    }

    /**
     * Renders the Phases 01-06 pocketwatch interior background.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _renderPocketwatchEnvironment(ctx, viewState) {
        const staticLayer = this._getStaticLayer();

        ctx.save();
        ctx.translate(viewState.cameraOffset.x, viewState.cameraOffset.y);
        ctx.drawImage(staticLayer, 0, 0);

        this._drawGearLayer(ctx, viewState.clockTime, 0);
        this._drawMovementBridges(ctx);
        this._drawGearLayer(ctx, viewState.clockTime, 1);
        this._drawBalanceWheel(ctx, viewState.clockTime);
        this._drawCenterBridgeCap(ctx);
        this._drawJewels(ctx);
        this._drawScrews(ctx);
        this._drawClockHands(ctx, viewState.clockTime);
        this._drawAtmosphericGlow(ctx, viewState.ambientTime);
        this._drawCrystalSheen(ctx, viewState.ambientTime);
        ctx.restore();

        this._drawDustMotes(ctx, viewState.ambientTime);
        this._drawVignette(ctx);
    }

    /**
     * Renders the Phase 07 underground Rising Chamber environment:
     * enormous gears, mechanical pillars, brass platforms, lower control levers,
     * water channels (visual placeholder only), and atmospheric lighting.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _renderRisingChamberEnvironment(ctx, viewState) {
        const chamberStatic = this._getRisingChamberStaticLayer();

        ctx.save();
        ctx.translate(viewState.cameraOffset.x, viewState.cameraOffset.y);
        ctx.drawImage(chamberStatic, 0, 0);

        // Enormous rotating underground brass & bronze gears
        const chamberGears = [
            { x: 170, y: 240, outerRadius: 128, innerRadius: 28, teeth: 32, toothDepth: 11, spokes: 6, speed: 0.11, tone: 'bronze' },
            { x: 1095, y: 235, outerRadius: 142, innerRadius: 32, teeth: 36, toothDepth: 12, spokes: 6, speed: -0.09, tone: 'brass' },
            { x: 640, y: 370, outerRadius: 178, innerRadius: 38, teeth: 44, toothDepth: 12, spokes: 8, speed: 0.07, tone: 'bronze' },
            { x: 865, y: 495, outerRadius: 96, innerRadius: 22, teeth: 24, toothDepth: 9, spokes: 5, speed: -0.15, tone: 'copper' },
            { x: 350, y: 525, outerRadius: 88, innerRadius: 20, teeth: 22, toothDepth: 8, spokes: 5, speed: 0.16, tone: 'gold' },
        ];
        for (const gear of chamberGears) {
            this._drawGear(ctx, gear, viewState.clockTime * gear.speed);
        }

        // Foreground brass platforms, mechanical pillars, dormant mainspring & levers
        this._drawChamberStructures(ctx, viewState.ambientTime, viewState.hazards);
        ctx.restore();

        // Atmospheric shafts & floating dust/mist motes
        this._drawChamberAtmosphere(ctx, viewState.ambientTime, viewState.hazards);
        this._drawDustMotes(ctx, viewState.ambientTime);
        this._drawVignette(ctx);
    }

    _getRisingChamberStaticLayer() {
        if (this._risingChamberStaticLayer) {
            return this._risingChamberStaticLayer;
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return offscreen;
        }

        const w = this.logicalWidth;
        const h = this.logicalHeight;
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
        bgGrad.addColorStop(0, '#090b0f');
        bgGrad.addColorStop(0.55, '#15191e');
        bgGrad.addColorStop(1, '#0b141a');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Masonry vault ribs & engineering drafting grid
        ctx.strokeStyle = 'rgba(196, 150, 72, 0.06)';
        ctx.lineWidth = 1;
        for (let x = 32; x < w; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        for (let y = 32; y < h; y += 64) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Recessed arched stone/bronze vault frame
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.14)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(640, 420, 440, Math.PI, 0);
        ctx.stroke();

        this._risingChamberStaticLayer = offscreen;
        return offscreen;
    }

    /**
     * Draws flanking mechanical pillars, elevated brass platforms,
     * lower control levers, and a dormant coiled mainspring housing placeholder.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} ambientTime
     */
    _drawChamberStructures(ctx, ambientTime, hazards = null) {
        const pillars = [72, 1172];
        for (const px of pillars) {
            const pillarGrad = ctx.createLinearGradient(px, 0, px + 36, 0);
            pillarGrad.addColorStop(0, '#3a2613');
            pillarGrad.addColorStop(0.45, '#8c642d');
            pillarGrad.addColorStop(1, '#26180b');
            ctx.fillStyle = pillarGrad;
            ctx.fillRect(px, 60, 36, 565);

            ctx.strokeStyle = 'rgba(248, 223, 156, 0.25)';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(px, 60, 36, 565);

            // Rivets along pillars
            ctx.fillStyle = PALETTE.brassBright;
            for (let y = 96; y < 600; y += 44) {
                ctx.beginPath();
                ctx.arc(px + 9, y, 2.2, 0, Math.PI * 2);
                ctx.arc(px + 27, y, 2.2, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Depth gauge ruler on right inner pillar face
        const waterCfg = hazards?.waterProfile ?? HAZARD_CONFIG.waterCycle;
        const gaugeHighY = hazards?.levelNumber >= 5
            ? (HAZARD_CONFIG.level5WaterCycle?.highWaterY ?? waterCfg.highWaterY)
            : waterCfg.highWaterY;
        ctx.save();
        ctx.strokeStyle = 'rgba(145, 226, 240, 0.45)';
        ctx.lineWidth = 1.2;
        for (let pct = 0; pct <= 100; pct += 25) {
            const gy = waterCfg.lowWaterY + (gaugeHighY - waterCfg.lowWaterY) * (pct / 100);
            ctx.beginPath();
            ctx.moveTo(1158, gy);
            ctx.lineTo(1172, gy);
            ctx.stroke();
        }
        ctx.restore();

        // Left & right brass work platforms
        const platforms = [
            { x: 108, y: 500, w: 220, h: 20 },
            { x: 950, y: 500, w: 222, h: 20 },
        ];
        for (const plat of platforms) {
            const pGrad = ctx.createLinearGradient(0, plat.y, 0, plat.y + plat.h);
            pGrad.addColorStop(0, PALETTE.brassMid);
            pGrad.addColorStop(0.5, '#6d4b1d');
            pGrad.addColorStop(1, '#2d1e10');
            ctx.fillStyle = pGrad;
            ctx.beginPath();
            ctx.roundRect(plat.x, plat.y, plat.w, plat.h, 4);
            ctx.fill();
            ctx.strokeStyle = 'rgba(248, 223, 156, 0.38)';
            ctx.stroke();
        }

        // Lower mechanical control levers (interactive when dry, disabled when submerged)
        const submerged = Boolean(hazards?.water?.leversSubmerged);
        const blockedFlash = Boolean(hazards && hazards.blockedLeverFlash > 0);
        for (let i = 0; i < HAZARD_CONFIG.levers.length; i++) {
            const lv = HAZARD_CONFIG.levers[i];
            const tilt = (i % 2 === 0 ? -0.26 : 0.26) + Math.sin(ambientTime * 0.8 + i) * 0.02;

            ctx.save();
            ctx.translate(lv.x, lv.y);
            ctx.fillStyle = submerged ? '#2b333a' : '#4c3216';
            ctx.fillRect(-14, -4, 28, 10);

            ctx.save();
            ctx.rotate(tilt);
            ctx.strokeStyle = submerged ? '#6e8c99' : PALETTE.brassBright;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -32);
            ctx.stroke();

            ctx.fillStyle = submerged
                ? (blockedFlash ? '#f0526c' : '#4b7a8a')
                : PALETTE.rubyCore;
            ctx.beginPath();
            ctx.arc(0, -34, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            this._drawCanvasTag(
                ctx,
                0,
                16,
                submerged ? (blockedFlash ? 'LOCKED!' : 'SUBMERGED') : lv.label
            );
            ctx.restore();
        }
    }

    /**
     * Renders dynamic rising/receding water in Level 2 using HazardSystem state.
     * @param {CanvasRenderingContext2D} ctx
     * @param {ReturnType<import('./hazards.js').HazardSystem['getRenderState']>} hazards
     * @param {number} ambientTime
     */
    _drawChamberWater(ctx, hazards, ambientTime) {
        const { waterY, phase } = hazards.water;
        const channelBottom = 720;
        const isWarn = phase === WaterPhase.WARNING;

        ctx.save();
        // Aqueduct rim ledge at low-water baseline
        ctx.fillStyle = '#251a10';
        ctx.fillRect(108, HAZARD_CONFIG.waterCycle.lowWaterY - 4, this.logicalWidth - 216, 6);

        // Warning glow band along the bottom & surge peak marker before rising
        if (isWarn) {
            const pulse = 0.2 + Math.abs(Math.sin(ambientTime * 8)) * 0.28;
            ctx.fillStyle = `rgba(235, 179, 82, ${pulse.toFixed(3)})`;
            ctx.fillRect(108, waterY - 10, this.logicalWidth - 216, 10);

            if (hazards.levelNumber >= 5 && Number.isFinite(hazards.water?.peakWaterY)) {
                const peakY = hazards.water.peakWaterY;
                ctx.save();
                ctx.setLineDash([8, 6]);
                ctx.strokeStyle = `rgba(248, 223, 156, ${(0.35 + pulse * 0.65).toFixed(3)})`;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(108, peakY);
                ctx.lineTo(this.logicalWidth - 108, peakY);
                ctx.stroke();
                ctx.setLineDash([]);
                this._drawCanvasTag(ctx, 184, peakY - 12, `SURGE PEAK (${hazards.water.surgeLabel ?? 'HIGH'})`);
                ctx.restore();
            }
        }

        // Subterranean water body
        const waterGrad = ctx.createLinearGradient(0, waterY, 0, channelBottom);
        waterGrad.addColorStop(0, 'rgba(44, 152, 176, 0.56)');
        waterGrad.addColorStop(0.45, 'rgba(18, 76, 98, 0.75)');
        waterGrad.addColorStop(1, 'rgba(7, 28, 40, 0.94)');
        ctx.fillStyle = waterGrad;

        const isExtremeWave = hazards.levelNumber >= 5;
        const waveAmp = phase === WaterPhase.RISING || phase === WaterPhase.HIGH_WATER
            ? (isExtremeWave ? 5.6 : 4.2)
            : 2.4;
        const waveSpeed = phase === WaterPhase.RISING ? (isExtremeWave ? 5.4 : 4.2) : 2.1;

        ctx.beginPath();
        ctx.moveTo(108, channelBottom);
        for (let x = 108; x <= this.logicalWidth - 108; x += 24) {
            const wave = Math.sin(x * 0.022 + ambientTime * waveSpeed) * waveAmp;
            ctx.lineTo(x, waterY + wave);
        }
        ctx.lineTo(this.logicalWidth - 108, channelBottom);
        ctx.closePath();
        ctx.fill();

        // Shimmering surface crest line
        ctx.strokeStyle = isWarn
            ? 'rgba(248, 223, 156, 0.78)'
            : 'rgba(155, 232, 245, 0.68)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 108; x <= this.logicalWidth - 108; x += 24) {
            const wave = Math.sin(x * 0.022 + ambientTime * waveSpeed) * waveAmp;
            if (x === 108) ctx.moveTo(x, waterY + wave);
            else ctx.lineTo(x, waterY + wave);
        }
        ctx.stroke();

        // Secondary opposing swell crest & rising bubbles in Level 5 extreme surges
        if (isExtremeWave && hazards.water?.levelRatio > 0.05) {
            ctx.strokeStyle = 'rgba(122, 219, 240, 0.34)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            for (let x = 108; x <= this.logicalWidth - 108; x += 24) {
                const wave2 = Math.cos(x * 0.031 - ambientTime * (waveSpeed * 0.85)) * (waveAmp * 0.65);
                if (x === 108) ctx.moveTo(x, waterY + 6 + wave2);
                else ctx.lineTo(x, waterY + 6 + wave2);
            }
            ctx.stroke();
        }
        for (const b of hazards.waterBubbles ?? []) {
            const alpha = Math.max(0, b.life / Math.max(0.01, b.maxLife));
            ctx.strokeStyle = `rgba(180, 242, 255, ${(alpha * 0.55).toFixed(3)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Concentric surface water ripples
        for (const r of hazards.waterRipples ?? []) {
            const alpha = Math.max(0, r.life / Math.max(0.01, r.maxLife));
            ctx.strokeStyle = `rgba(175, 240, 255, ${(alpha * 0.65).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Animated water splash droplets
        for (const d of hazards.splashes ?? []) {
            const alpha = Math.max(0, d.life / Math.max(0.01, d.maxLife));
            ctx.fillStyle = `rgba(165, 238, 255, ${(alpha * 0.9).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.size * alpha + 0.6, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    /**
     * Renders slipping mainspring coils, rail tracks, danger zones, and sparks.
     * @param {CanvasRenderingContext2D} ctx
     * @param {ReturnType<import('./hazards.js').HazardSystem['getRenderState']>} hazards
     * @param {number} ambientTime
     */
    _drawMainspringCoils(ctx, hazards, ambientTime) {
        ctx.save();

        for (const coil of hazards.coils) {
            // Visible predefined rail track (linear, arc, orbital, figure-8, or zigzag)
            ctx.save();
            ctx.setLineDash([5, 6]);
            ctx.strokeStyle = 'rgba(229, 190, 107, 0.24)';
            ctx.lineWidth = 2;
            const steps = (coil.pattern && coil.pattern !== 'linear') ? 36 : 1;
            ctx.beginPath();
            for (let sIdx = 0; sIdx <= steps; sIdx++) {
                const pt = evaluateCoilTrackPoint(coil, sIdx / steps);
                if (sIdx === 0) ctx.moveTo(pt.x, pt.y);
                else ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();
            ctx.restore();

            // Danger zone ring
            ctx.save();
            ctx.translate(coil.x, coil.y);
            if (coil.state === CoilState.WARNING) {
                const warnAlpha = 0.45 + Math.abs(Math.sin(ambientTime * 14)) * 0.45;
                ctx.strokeStyle = `rgba(248, 190, 82, ${warnAlpha.toFixed(3)})`;
                ctx.fillStyle = `rgba(248, 190, 82, ${(warnAlpha * 0.22).toFixed(3)})`;
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.arc(0, 0, coil.dangerRadius + 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            } else if (coil.isDangerous) {
                ctx.strokeStyle = 'rgba(240, 82, 108, 0.85)';
                ctx.fillStyle = 'rgba(240, 82, 108, 0.18)';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(0, 0, coil.dangerRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            } else {
                ctx.strokeStyle = 'rgba(212, 168, 88, 0.26)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(0, 0, coil.dangerRadius, 0, Math.PI * 2);
                ctx.stroke();
            }

            // Coiled metallic spring body
            ctx.rotate(coil.angle);
            ctx.fillStyle = '#2b1b0e';
            ctx.beginPath();
            ctx.arc(0, 0, coil.radius, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = coil.isDangerous
                ? '#ffb39b'
                : coil.state === CoilState.WARNING
                    ? PALETTE.goldHighlight
                    : PALETTE.brassMid;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            const turns = 3.2;
            const steps = 42;
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const r = 3 + t * (coil.radius - 4);
                const a = t * turns * Math.PI * 2;
                const px = Math.cos(a) * r;
                const py = Math.sin(a) * r;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.stroke();

            // Center arbor rivet
            ctx.fillStyle = coil.isDangerous ? PALETTE.rubyGlow : PALETTE.brassBright;
            ctx.beginPath();
            ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // Collision spark burst & shockwave rings
        for (const s of hazards.sparks) {
            const alpha = Math.max(0, s.life / s.maxLife);
            ctx.fillStyle = `rgba(255, 210, 120, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 2.8 * alpha + 1, 0, Math.PI * 2);
            ctx.fill();
        }
        for (const ring of hazards.impactRings ?? []) {
            const alpha = Math.max(0, ring.life / Math.max(0.01, ring.maxLife));
            ctx.strokeStyle = `rgba(240, 82, 108, ${(alpha * 0.85).toFixed(3)})`;
            ctx.lineWidth = 3 * alpha + 0.8;
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(248, 223, 156, ${(alpha * 0.65).toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, ring.radius * 0.68, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.restore();
    }

    /**
     * Renders Level 3 moving clockwork obstacles, boundaries, warning beacons,
     * and active collision zones.
     * @param {CanvasRenderingContext2D} ctx
     * @param {ReturnType<import('./hazards.js').HazardSystem['getRenderState']>} hazards
     * @param {number} ambientTime
     */
    _drawClockworkObstacles(ctx, hazards, ambientTime) {
        if (!hazards.obstacles || hazards.obstacles.length === 0) {
            return;
        }

        const drawers = {
            [ObstacleType.GEAR_BARRIER]: (obs) => this._drawGearBarrier(ctx, obs, ambientTime),
            [ObstacleType.SLIDING_BLOCK]: (obs) => this._drawSlidingBlock(ctx, obs, ambientTime),
            [ObstacleType.MOVING_PLATFORM]: (obs) => this._drawMovingPlatform(ctx, obs, ambientTime),
            [ObstacleType.PENDULUM_HAMMER]: (obs) => this._drawPendulumHammer(ctx, obs, ambientTime),
            [ObstacleType.CLOCKWORK_ARM]: (obs) => this._drawClockworkArm(ctx, obs, ambientTime),
        };

        ctx.save();
        for (const obs of hazards.obstacles) {
            const drawFn = drawers[obs.type];
            if (drawFn) {
                drawFn(obs);
            }
        }
        ctx.restore();
    }

    _getObstacleColors(obs, ambientTime) {
        const isWarn = obs.state === ObstacleState.WARNING;
        const isActive = obs.isDangerous;
        const warnFlash = 0.45 + Math.abs(Math.sin(ambientTime * 14)) * 0.55;
        return {
            isWarn,
            isActive,
            warnFlash,
            stroke: isActive
                ? 'rgba(240, 82, 108, 0.92)'
                : isWarn
                    ? `rgba(248, 190, 82, ${warnFlash.toFixed(3)})`
                    : 'rgba(212, 168, 88, 0.34)',
            fill: isActive
                ? 'rgba(240, 82, 108, 0.18)'
                : isWarn
                    ? `rgba(248, 190, 82, ${(warnFlash * 0.22).toFixed(3)})`
                    : 'rgba(212, 168, 88, 0.05)',
        };
    }

    _drawWarningBeacon(ctx, x, y, obs, ambientTime) {
        if (obs.state !== ObstacleState.WARNING && !obs.isDangerous) {
            return;
        }
        const flash = 0.5 + 0.5 * Math.sin(ambientTime * 16);
        ctx.save();
        ctx.fillStyle = obs.isDangerous ? '#f0526c' : `rgba(248, 190, 82, ${(0.55 + flash * 0.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, obs.isDangerous ? 5 : 4 + flash * 2.5, 0, Math.PI * 2);
        ctx.fill();

        if (obs.state === ObstacleState.WARNING) {
            ctx.font = '700 10px Cinzel, serif';
            ctx.fillStyle = '#ffe59f';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('!', x, y - 12);
        }
        ctx.restore();
    }

    _drawGearBarrier(ctx, obs, ambientTime) {
        const colors = this._getObstacleColors(obs, ambientTime);
        const outerLimit = obs.outerRadius + obs.toothDepth;

        ctx.save();
        ctx.translate(obs.x, obs.y);

        // Defined rotation boundary ring
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = colors.isActive || colors.isWarn ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, outerLimit + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Visible active opposing barrier sectors (collision arcs)
        for (const baseAngle of [obs.angle, obs.angle + Math.PI]) {
            ctx.fillStyle = colors.fill;
            ctx.strokeStyle = colors.stroke;
            ctx.lineWidth = colors.isActive ? 2.4 : 1.5;
            ctx.beginPath();
            ctx.arc(0, 0, outerLimit, baseAngle - obs.sectorHalfAngle, baseAngle + obs.sectorHalfAngle);
            ctx.arc(0, 0, obs.innerRimRadius, baseAngle + obs.sectorHalfAngle, baseAngle - obs.sectorHalfAngle, true);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }

        // Rotating gear body with prominent teeth along active barrier arcs
        ctx.rotate(obs.angle);
        ctx.fillStyle = colors.isActive ? '#4a1d19' : '#3d2814';
        ctx.strokeStyle = colors.isActive ? '#ff9eb0' : colors.isWarn ? PALETTE.goldHighlight : PALETTE.brassMid;
        ctx.lineWidth = 2;

        const toothCount = obs.teeth;
        const step = (Math.PI * 2) / toothCount;
        ctx.beginPath();
        for (let i = 0; i < toothCount; i++) {
            const a = i * step;
            const inSector =
                Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI) <= obs.sectorHalfAngle ||
                Math.abs(((a + Math.PI + Math.PI) % (Math.PI * 2)) - Math.PI) <= obs.sectorHalfAngle;
            const rTop = inSector ? obs.outerRadius + obs.toothDepth : obs.outerRadius - 2;
            const rBase = obs.outerRadius - 8;
            ctx.lineTo(Math.cos(a - step * 0.28) * rBase, Math.sin(a - step * 0.28) * rBase);
            ctx.lineTo(Math.cos(a - step * 0.16) * rTop, Math.sin(a - step * 0.16) * rTop);
            ctx.lineTo(Math.cos(a + step * 0.16) * rTop, Math.sin(a + step * 0.16) * rTop);
            ctx.lineTo(Math.cos(a + step * 0.28) * rBase, Math.sin(a + step * 0.28) * rBase);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Central hub axle
        ctx.fillStyle = colors.isActive ? PALETTE.rubyGlow : PALETTE.brassBright;
        ctx.beginPath();
        ctx.arc(0, 0, obs.hubRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1b1108';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();
        this._drawWarningBeacon(ctx, obs.x, obs.y - outerLimit - 8, obs, ambientTime);
    }

    _drawSlidingBlock(ctx, obs, ambientTime) {
        const colors = this._getObstacleColors(obs, ambientTime);
        const halfW = obs.width * 0.5;
        const halfH = obs.height * 0.5;
        const minX = Math.min(obs.start.x, obs.end.x) - halfW - 6;
        const maxX = Math.max(obs.start.x, obs.end.x) + halfW + 6;

        // Horizontal slide rail and fixed mechanical bumper stops
        ctx.save();
        ctx.fillStyle = 'rgba(20, 14, 9, 0.75)';
        ctx.fillRect(minX, obs.start.y - 5, maxX - minX, 10);
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 5]);
        ctx.strokeRect(minX, obs.start.y - halfH - 2, maxX - minX, obs.height + 4);
        ctx.setLineDash([]);

        for (const bumperX of [minX, maxX - 8]) {
            ctx.fillStyle = '#6f4c20';
            ctx.fillRect(bumperX, obs.start.y - halfH - 4, 8, obs.height + 8);
            ctx.strokeStyle = PALETTE.brassBright;
            ctx.strokeRect(bumperX, obs.start.y - halfH - 4, 8, obs.height + 8);
        }

        // Sliding brass block body
        ctx.translate(obs.x, obs.y);
        const blockGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
        blockGrad.addColorStop(0, colors.isActive ? '#d97157' : '#d8ae5e');
        blockGrad.addColorStop(0.5, colors.isActive ? '#7f2424' : '#7a5220');
        blockGrad.addColorStop(1, '#2f1c0b');

        ctx.fillStyle = blockGrad;
        ctx.beginPath();
        ctx.roundRect(-halfW, -halfH, obs.width, obs.height, 4);
        ctx.fill();

        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = colors.isActive || colors.isWarn ? 2.5 : 1.5;
        ctx.stroke();

        // Hazard diagonal chevrons
        ctx.strokeStyle = colors.isActive ? 'rgba(255, 195, 195, 0.55)' : 'rgba(248, 223, 156, 0.35)';
        ctx.lineWidth = 2;
        for (let sx = -halfW + 10; sx < halfW - 6; sx += 14) {
            ctx.beginPath();
            ctx.moveTo(sx, halfH - 4);
            ctx.lineTo(sx + 8, -halfH + 4);
            ctx.stroke();
        }
        ctx.restore();

        this._drawWarningBeacon(ctx, obs.x, obs.y - halfH - 10, obs, ambientTime);
    }

    _drawMovingPlatform(ctx, obs, ambientTime) {
        const colors = this._getObstacleColors(obs, ambientTime);
        const halfW = obs.width * 0.5;
        const halfH = obs.height * 0.5;
        const minX = Math.min(obs.start.x, obs.end.x) - halfW - 6;
        const maxX = Math.max(obs.start.x, obs.end.x) + halfW + 6;
        const minY = Math.min(obs.start.y, obs.end.y) - halfH - 6;
        const maxY = Math.max(obs.start.y, obs.end.y) + halfH + 6;

        ctx.save();
        // Dual vertical guide rails & counterweight track envelope
        ctx.strokeStyle = 'rgba(204, 154, 78, 0.35)';
        ctx.lineWidth = 4;
        for (const offsetX of [-halfW + 8, halfW - 8]) {
            ctx.beginPath();
            ctx.moveTo(obs.start.x + offsetX, minY + 4);
            ctx.lineTo(obs.end.x + offsetX, maxY - 4);
            ctx.stroke();
        }
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.setLineDash([]);

        // Platform carriage body
        ctx.translate(obs.x, obs.y);
        const platGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
        platGrad.addColorStop(0, colors.isActive ? '#e38063' : '#ecc574');
        platGrad.addColorStop(0.45, colors.isActive ? '#8f2929' : '#855a22');
        platGrad.addColorStop(1, '#2a1809');
        ctx.fillStyle = platGrad;
        ctx.beginPath();
        ctx.roundRect(-halfW, -halfH, obs.width, obs.height, 4);
        ctx.fill();

        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = colors.isActive || colors.isWarn ? 2.4 : 1.5;
        ctx.stroke();

        // Corner rivets & indicator lenses
        ctx.fillStyle = colors.isActive ? PALETTE.rubyGlow : PALETTE.brassBright;
        for (const rx of [-halfW + 8, halfW - 8]) {
            ctx.beginPath();
            ctx.arc(rx, 0, 3.2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        this._drawWarningBeacon(ctx, obs.x, obs.y - halfH - 10, obs, ambientTime);
    }

    _drawPendulumHammer(ctx, obs, ambientTime) {
        const colors = this._getObstacleColors(obs, ambientTime);

        ctx.save();
        // Swept boundary arc corridor
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = colors.isActive || colors.isWarn ? 2.1 : 1.3;
        ctx.beginPath();
        ctx.arc(obs.pivot.x, obs.pivot.y, obs.length, obs.minAngle, obs.maxAngle);
        ctx.stroke();
        ctx.setLineDash([]);

        // Danger aura around hammer head
        ctx.fillStyle = colors.fill;
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(obs.headX, obs.headY, obs.headRadius + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Rigid pendulum shaft
        ctx.strokeStyle = colors.isActive ? '#ffb39b' : PALETTE.brassBright;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(obs.pivot.x, obs.pivot.y);
        ctx.lineTo(obs.headX, obs.headY);
        ctx.stroke();

        // Top pivot mount
        ctx.fillStyle = '#33200f';
        ctx.strokeStyle = PALETTE.brassBright;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(obs.pivot.x, obs.pivot.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Heavy brass hammer head rotated perpendicular to shaft
        ctx.translate(obs.headX, obs.headY);
        ctx.rotate(obs.angle - Math.PI * 0.5);
        const hw = obs.headWidth * 0.5;
        const hh = obs.headHeight * 0.5;
        ctx.fillStyle = colors.isActive ? '#7f2424' : '#734f20';
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, obs.headWidth, obs.headHeight, 5);
        ctx.fill();
        ctx.strokeStyle = colors.isActive ? '#ff9eb0' : PALETTE.goldHighlight;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        this._drawWarningBeacon(ctx, obs.pivot.x, obs.pivot.y + 18, obs, ambientTime);
    }

    _drawClockworkArm(ctx, obs, ambientTime) {
        const colors = this._getObstacleColors(obs, ambientTime);

        ctx.save();
        // Circular swept perimeter boundary
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = colors.isActive || colors.isWarn ? 2.1 : 1.25;
        ctx.beginPath();
        ctx.arc(obs.pivot.x, obs.pivot.y, obs.length + (obs.tipRadius ?? 11), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Sweeping arm danger halo & bar
        ctx.strokeStyle = colors.fill;
        ctx.lineWidth = ((obs.armRadius ?? 8) + 6) * 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(obs.tailX, obs.tailY);
        ctx.lineTo(obs.tipX, obs.tipY);
        ctx.stroke();

        ctx.strokeStyle = colors.isActive ? '#f49d8a' : PALETTE.brassBright;
        ctx.lineWidth = (obs.armRadius ?? 8) * 1.6;
        ctx.beginPath();
        ctx.moveTo(obs.tailX, obs.tailY);
        ctx.lineTo(obs.tipX, obs.tipY);
        ctx.stroke();

        // Counterweight tail & sweeping striker tip
        ctx.fillStyle = '#4a3117';
        ctx.strokeStyle = PALETTE.brassMid;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(obs.tailX, obs.tailY, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = colors.isActive ? PALETTE.rubyGlow : colors.isWarn ? PALETTE.goldHighlight : PALETTE.brassBright;
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(obs.tipX, obs.tipY, obs.tipRadius ?? 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Fixed pivot hub
        ctx.fillStyle = '#26170a';
        ctx.strokeStyle = PALETTE.brassBright;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(obs.pivot.x, obs.pivot.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
        this._drawWarningBeacon(ctx, obs.pivot.x, obs.pivot.y - 20, obs, ambientTime);
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} ambientTime
     */
    _drawChamberAtmosphere(ctx, ambientTime, hazards = null) {
        const pulse = 0.09 + Math.sin(ambientTime * 0.85) * 0.02;
        const warmGlow = ctx.createRadialGradient(640, 320, 40, 640, 360, 420);
        warmGlow.addColorStop(0, `rgba(235, 179, 82, ${pulse})`);
        warmGlow.addColorStop(1, 'rgba(235, 179, 82, 0)');
        ctx.fillStyle = warmGlow;
        ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);

        const waterAlpha = hazards?.water?.phase === WaterPhase.HIGH_WATER ? 0.24 : 0.14;
        const waterGlow = ctx.createLinearGradient(0, 520, 0, 720);
        waterGlow.addColorStop(0, 'rgba(72, 180, 200, 0)');
        waterGlow.addColorStop(1, `rgba(72, 180, 200, ${waterAlpha})`);
        ctx.fillStyle = waterGlow;
        ctx.fillRect(0, 520, this.logicalWidth, 200);
    }

    /**
     * Renders the Phase 09 Coilworks Labyrinth manufacturing chamber:
     * large rotating gear assemblies, brass mechanical bridges, vertical clockwork
     * towers, decorative industrial pipes, moving background pistons, and lighting.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _renderCoilworksLabyrinthEnvironment(ctx, viewState) {
        const staticLayer = this._getCoilworksStaticLayer();

        ctx.save();
        ctx.translate(viewState.cameraOffset.x, viewState.cameraOffset.y);
        ctx.drawImage(staticLayer, 0, 0);

        // Moving background reciprocating machinery (vertical pistons & crossheads)
        const pistons = [
            { x: 310, phase: 0.0 },
            { x: 525, phase: 2.1 },
            { x: 985, phase: 1.05 },
        ];
        for (const p of pistons) {
            const stroke = Math.sin(viewState.clockTime * 1.45 + p.phase) * 28;
            ctx.save();
            ctx.strokeStyle = 'rgba(204, 154, 78, 0.38)';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(p.x, 96);
            ctx.lineTo(p.x, 225 + stroke);
            ctx.stroke();

            ctx.fillStyle = '#6c4921';
            ctx.strokeStyle = 'rgba(248, 223, 156, 0.35)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect(p.x - 16, 215 + stroke, 32, 24, 4);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        // Large interlocking gear assemblies
        const assemblyGears = [
            { x: 205, y: 235, outerRadius: 118, innerRadius: 26, teeth: 32, toothDepth: 10, spokes: 6, speed: 0.13, tone: 'bronze' },
            { x: 375, y: 270, outerRadius: 72, innerRadius: 18, teeth: 20, toothDepth: 8, spokes: 5, speed: -0.21, tone: 'brass' },
            { x: 782, y: 315, outerRadius: 175, innerRadius: 36, teeth: 46, toothDepth: 12, spokes: 8, speed: 0.08, tone: 'bronze' },
            { x: 985, y: 265, outerRadius: 92, innerRadius: 22, teeth: 24, toothDepth: 9, spokes: 6, speed: -0.15, tone: 'copper' },
            { x: 645, y: 475, outerRadius: 98, innerRadius: 24, teeth: 26, toothDepth: 9, spokes: 5, speed: -0.14, tone: 'gold' },
        ];
        for (const gear of assemblyGears) {
            this._drawGear(ctx, gear, viewState.clockTime * gear.speed);
        }

        // Horizontal brass mechanical bridge girders spanning the labyrinth
        const bridgeGrad = ctx.createLinearGradient(0, 146, 0, 168);
        bridgeGrad.addColorStop(0, '#a87b39');
        bridgeGrad.addColorStop(0.5, '#6a491c');
        bridgeGrad.addColorStop(1, '#2b1b0c');
        ctx.fillStyle = bridgeGrad;
        ctx.fillRect(108, 148, this.logicalWidth - 216, 18);
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.28)';
        ctx.strokeRect(108, 148, this.logicalWidth - 216, 18);

        // Reuse shared chamber structures, platforms, and interactive lower levers
        this._drawChamberStructures(ctx, viewState.ambientTime, viewState.hazards);
        ctx.restore();

        this._drawChamberAtmosphere(ctx, viewState.ambientTime, viewState.hazards);
        this._drawDustMotes(ctx, viewState.ambientTime);
        this._drawVignette(ctx);
    }

    _getCoilworksStaticLayer() {
        if (this._coilworksStaticLayer) {
            return this._coilworksStaticLayer;
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return offscreen;
        }

        const w = this.logicalWidth;
        const h = this.logicalHeight;
        const bgGrad = ctx.createRadialGradient(740, 320, 80, 640, 360, 740);
        bgGrad.addColorStop(0, '#22170e');
        bgGrad.addColorStop(0.55, '#130e0b');
        bgGrad.addColorStop(1, '#09090d');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Industrial drafting grid
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.05)';
        ctx.lineWidth = 1;
        for (let x = 48; x < w; x += 48) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        for (let y = 48; y < h; y += 48) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Decorative copper/brass industrial pipes along upper & side walls
        const drawPipe = (x1, y1, x2, y2, thickness) => {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#4c2b16';
            ctx.lineWidth = thickness + 4;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            ctx.strokeStyle = '#9a5b32';
            ctx.lineWidth = thickness;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(248, 223, 156, 0.32)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1 - thickness * 0.25);
            ctx.lineTo(x2, y2 - thickness * 0.25);
            ctx.stroke();
            ctx.restore();
        };

        drawPipe(108, 104, 1172, 104, 14);
        drawPipe(148, 104, 148, 500, 12);
        drawPipe(1132, 104, 1132, 500, 12);

        // Vertical clockwork structural columns
        for (const cx of [540, 1015]) {
            const colGrad = ctx.createLinearGradient(cx - 12, 0, cx + 12, 0);
            colGrad.addColorStop(0, '#2a1c10');
            colGrad.addColorStop(0.5, '#593d20');
            colGrad.addColorStop(1, '#1d130a');
            ctx.fillStyle = colGrad;
            ctx.fillRect(cx - 10, 104, 20, 420);
        }

        this._coilworksStaticLayer = offscreen;
        return offscreen;
    }

    /**
     * Renders the Phase 13 Flooded Orrery observatory environment:
     * concentric rotating astronomical rings, planetary brass gears, calm flooded water mirror,
     * and celestial lighting (advanced water hazards reserved for Phase 14).
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _renderFloodedOrreryEnvironment(ctx, viewState) {
        const staticLayer = this._getOrreryStaticLayer();

        ctx.save();
        ctx.translate(viewState.cameraOffset.x, viewState.cameraOffset.y);
        ctx.drawImage(staticLayer, 0, 0);

        const orreryCenter = { x: 800, y: 300 };
        const isFinaleMode = Boolean(viewState.tracing?.blueprint?.isFinale);

        if (isFinaleMode) {
            const auraPulse = 0.14 + Math.sin(viewState.ambientTime * 2.2) * 0.05;
            const finaleAura = ctx.createRadialGradient(
                orreryCenter.x,
                orreryCenter.y,
                30,
                orreryCenter.x,
                orreryCenter.y,
                260
            );
            finaleAura.addColorStop(0, `rgba(248, 223, 156, ${auraPulse.toFixed(3)})`);
            finaleAura.addColorStop(0.6, `rgba(111, 210, 232, ${(auraPulse * 0.45).toFixed(3)})`);
            finaleAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = finaleAura;
            ctx.beginPath();
            ctx.arc(orreryCenter.x, orreryCenter.y, 260, 0, Math.PI * 2);
            ctx.fill();
        }

        // Rotating celestial gear mechanisms behind the orrery
        const orreryGears = [
            { x: 215, y: 245, outerRadius: 112, innerRadius: 24, teeth: 28, toothDepth: 9, spokes: 6, speed: 0.11, tone: 'bronze' },
            { x: 465, y: 260, outerRadius: 68, innerRadius: 16, teeth: 18, toothDepth: 7, spokes: 5, speed: -0.18, tone: 'brass' },
            { x: 800, y: 300, outerRadius: 176, innerRadius: 34, teeth: 44, toothDepth: 11, spokes: 8, speed: 0.06, tone: 'brass' },
            { x: 1025, y: 255, outerRadius: 84, innerRadius: 20, teeth: 22, toothDepth: 8, spokes: 6, speed: -0.14, tone: 'gold' },
            { x: 640, y: 465, outerRadius: 86, innerRadius: 20, teeth: 24, toothDepth: 8, spokes: 5, speed: -0.12, tone: 'copper' },
        ];
        for (const gear of orreryGears) {
            this._drawGear(ctx, gear, viewState.clockTime * gear.speed);
        }

        // Concentric rotating astronomical gimbal rings & orbiting planetary brass nodes
        const rings = [
            { radius: 214, width: 5, speed: 0.09, ticks: 36, planetAngle: 0.4 },
            { radius: 162, width: 4, speed: -0.15, ticks: 24, planetAngle: 2.1 },
            { radius: 112, width: 3, speed: 0.24, ticks: 16, planetAngle: 4.0 },
        ];
        for (const ring of rings) {
            const rot = viewState.clockTime * ring.speed;
            ctx.save();
            ctx.translate(orreryCenter.x, orreryCenter.y);
            ctx.rotate(rot);

            ctx.strokeStyle = 'rgba(235, 202, 122, 0.34)';
            ctx.lineWidth = ring.width;
            ctx.beginPath();
            ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(130, 212, 232, 0.25)';
            ctx.lineWidth = 1.2;
            for (let i = 0; i < ring.ticks; i++) {
                const a = (i / ring.ticks) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * (ring.radius - 6), Math.sin(a) * (ring.radius - 6));
                ctx.lineTo(Math.cos(a) * (ring.radius + 6), Math.sin(a) * (ring.radius + 6));
                ctx.stroke();
            }

            // Orbiting brass planet satellite
            const px = Math.cos(ring.planetAngle) * ring.radius;
            const py = Math.sin(ring.planetAngle) * ring.radius;
            ctx.fillStyle = PALETTE.goldHighlight;
            ctx.beginPath();
            ctx.arc(px, py, 6.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#33200f';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
        }

        // Flooded lower water basin (static preview only when active hazards are off)
        if (!viewState.hazards?.enabled) {
            const basinY = 556;
            const basinGrad = ctx.createLinearGradient(0, basinY, 0, 720);
            basinGrad.addColorStop(0, 'rgba(36, 118, 146, 0.36)');
            basinGrad.addColorStop(0.5, 'rgba(18, 66, 88, 0.62)');
            basinGrad.addColorStop(1, 'rgba(8, 28, 42, 0.88)');
            ctx.fillStyle = basinGrad;
            ctx.fillRect(108, basinY, this.logicalWidth - 216, 720 - basinY);

            ctx.strokeStyle = 'rgba(155, 232, 248, 0.45)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let x = 108; x <= this.logicalWidth - 108; x += 18) {
                const wy = basinY + Math.sin(x * 0.04 + viewState.ambientTime * 2.1) * 2.5;
                if (x === 108) ctx.moveTo(x, wy);
                else ctx.lineTo(x, wy);
            }
            ctx.stroke();

            for (const px of [72, 1172]) {
                const pGrad = ctx.createLinearGradient(px, 0, px + 36, 0);
                pGrad.addColorStop(0, '#23323e');
                pGrad.addColorStop(0.5, '#7e6338');
                pGrad.addColorStop(1, '#1a232b');
                ctx.fillStyle = pGrad;
                ctx.fillRect(px, 60, 36, 565);
                ctx.strokeStyle = 'rgba(155, 232, 248, 0.25)';
                ctx.strokeRect(px, 60, 36, 565);
            }
        } else {
            this._drawChamberStructures(ctx, viewState.ambientTime, viewState.hazards);
        }

        ctx.restore();
        this._drawChamberAtmosphere(ctx, viewState.ambientTime, viewState.hazards);
        this._drawDustMotes(ctx, viewState.ambientTime);
        this._drawVignette(ctx);
    }

    _getOrreryStaticLayer() {
        if (this._orreryStaticLayer) {
            return this._orreryStaticLayer;
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return offscreen;
        }

        const w = this.logicalWidth;
        const h = this.logicalHeight;
        const bgGrad = ctx.createRadialGradient(780, 300, 70, 640, 360, 780);
        bgGrad.addColorStop(0, '#102430');
        bgGrad.addColorStop(0.55, '#0c1620');
        bgGrad.addColorStop(1, '#070a10');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Celestial azimuth grid & compass meridians
        ctx.strokeStyle = 'rgba(130, 212, 232, 0.06)';
        ctx.lineWidth = 1;
        for (let r = 90; r <= 540; r += 90) {
            ctx.beginPath();
            ctx.arc(800, 300, r, 0, Math.PI * 2);
            ctx.stroke();
        }
        for (let a = 0; a < Math.PI; a += Math.PI / 6) {
            ctx.beginPath();
            ctx.moveTo(800 - Math.cos(a) * 560, 300 - Math.sin(a) * 560);
            ctx.lineTo(800 + Math.cos(a) * 560, 300 + Math.sin(a) * 560);
            ctx.stroke();
        }

        // Brass observatory overhead dome arches
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.22)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(640, 560, 520, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();

        this._orreryStaticLayer = offscreen;
        return offscreen;
    }

    /**
     * Renders the Phase 17 Grand Horology cathedral clockwork chamber:
     * monumental interlocking bronze/brass/gold gears, oscillating escapement wheel,
     * sweeping giant chronometer hands, and warm imperial lighting.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _renderGrandHorologyEnvironment(ctx, viewState) {
        const staticLayer = this._getGrandHorologyStaticLayer();

        ctx.save();
        ctx.translate(viewState.cameraOffset.x, viewState.cameraOffset.y);
        ctx.drawImage(staticLayer, 0, 0);

        const cathedralGears = [
            { x: 205, y: 215, outerRadius: 122, innerRadius: 28, teeth: 32, toothDepth: 10, spokes: 6, speed: 0.12, tone: 'bronze' },
            { x: 465, y: 248, outerRadius: 76, innerRadius: 18, teeth: 20, toothDepth: 8, spokes: 5, speed: -0.2, tone: 'gold' },
            { x: 820, y: 295, outerRadius: 196, innerRadius: 40, teeth: 52, toothDepth: 12, spokes: 8, speed: 0.06, tone: 'brass' },
            { x: 1045, y: 245, outerRadius: 94, innerRadius: 22, teeth: 26, toothDepth: 9, spokes: 6, speed: -0.14, tone: 'gold' },
            { x: 645, y: 478, outerRadius: 96, innerRadius: 22, teeth: 26, toothDepth: 9, spokes: 6, speed: -0.13, tone: 'copper' },
            { x: 1030, y: 465, outerRadius: 74, innerRadius: 18, teeth: 20, toothDepth: 8, spokes: 5, speed: 0.17, tone: 'bronze' },
        ];
        for (const gear of cathedralGears) {
            this._drawGear(ctx, gear, viewState.clockTime * gear.speed);
        }

        // Animated cathedral balance wheel at upper-west escapement bay
        ctx.save();
        ctx.translate(348, 232);
        ctx.rotate(Math.sin(viewState.clockTime * 3.4) * 0.72);
        ctx.strokeStyle = PALETTE.goldHighlight;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 2.4;
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * 42, Math.sin(a) * 42);
            ctx.stroke();
        }
        ctx.fillStyle = PALETTE.rubyCore;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Sweeping monumental brass clock hands behind main dial center (820, 295)
        ctx.save();
        ctx.translate(820, 295);
        const isVictory = Boolean(viewState.isGrandFinaleVictory);
        const hrAngle = viewState.clockTime * (isVictory ? 0.24 : 0.08) - Math.PI * 0.3;
        const minAngle = viewState.clockTime * (isVictory ? 0.92 : 0.34) - Math.PI * 0.75;
        ctx.strokeStyle = isVictory ? 'rgba(255, 236, 175, 0.78)' : 'rgba(248, 223, 156, 0.36)';
        ctx.lineCap = 'round';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(hrAngle) * 24, -Math.sin(hrAngle) * 24);
        ctx.lineTo(Math.cos(hrAngle) * 112, Math.sin(hrAngle) * 112);
        ctx.stroke();

        ctx.strokeStyle = isVictory ? 'rgba(255, 222, 132, 0.85)' : 'rgba(235, 190, 107, 0.44)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(minAngle) * 28, -Math.sin(minAngle) * 28);
        ctx.lineTo(Math.cos(minAngle) * 165, Math.sin(minAngle) * 165);
        ctx.stroke();
        ctx.restore();

        // Ornate antique brass flanking columns (and interactive lower controls when hazards enabled)
        const hazards = viewState.hazards;
        if (hazards?.enabled) {
            this._drawChamberStructures(ctx, viewState.ambientTime, hazards);

            // Cathedral warning indicator lamps atop flanking columns
            const hasWarn =
                hazards.water?.phase === WaterPhase.WARNING ||
                hazards.coils?.some((c) => c.state === CoilState.WARNING) ||
                hazards.obstacles?.some((o) => o.state === ObstacleState.WARNING);
            const hasDanger =
                hazards.recoveryStunRemaining > 0 ||
                hazards.water?.inputSubmerged ||
                hazards.coils?.some((c) => c.isDangerous) ||
                hazards.obstacles?.some((o) => o.isDangerous);

            if (hasWarn || hasDanger) {
                const pulse = 0.5 + 0.5 * Math.sin(viewState.ambientTime * 14);
                for (const lx of [90, 1190]) {
                    const lampColor = hasDanger
                        ? `rgba(240, 82, 108, ${(0.35 + pulse * 0.4).toFixed(3)})`
                        : `rgba(248, 190, 82, ${(0.3 + pulse * 0.38).toFixed(3)})`;
                    const glow = ctx.createRadialGradient(lx, 76, 4, lx, 76, 48);
                    glow.addColorStop(0, lampColor);
                    glow.addColorStop(1, 'rgba(248, 190, 82, 0)');
                    ctx.fillStyle = glow;
                    ctx.beginPath();
                    ctx.arc(lx, 76, 48, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.fillStyle = hasDanger ? PALETTE.rubyGlow : PALETTE.goldHighlight;
                    ctx.beginPath();
                    ctx.arc(lx, 76, 7.5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        } else {
            for (const px of [72, 1172]) {
                const pGrad = ctx.createLinearGradient(px, 0, px + 36, 0);
                pGrad.addColorStop(0, '#3a2410');
                pGrad.addColorStop(0.5, '#a87d39');
                pGrad.addColorStop(1, '#261709');
                ctx.fillStyle = pGrad;
                ctx.fillRect(px, 60, 36, 565);
                ctx.strokeStyle = 'rgba(248, 223, 156, 0.35)';
                ctx.strokeRect(px, 60, 36, 565);
            }
        }

        ctx.restore();
        if (hazards?.enabled) {
            this._drawChamberAtmosphere(ctx, viewState.ambientTime, hazards);
        } else {
            this._drawAtmosphericGlow(ctx, viewState.ambientTime);
        }
        this._drawDustMotes(ctx, viewState.ambientTime);
        this._drawVignette(ctx);
    }

    _getGrandHorologyStaticLayer() {
        if (this._grandHorologyStaticLayer) {
            return this._grandHorologyStaticLayer;
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return offscreen;
        }

        const w = this.logicalWidth;
        const h = this.logicalHeight;
        const bgGrad = ctx.createRadialGradient(820, 295, 70, 640, 360, 790);
        bgGrad.addColorStop(0, '#2c1e0e');
        bgGrad.addColorStop(0.55, '#191109');
        bgGrad.addColorStop(1, '#090604');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Imperial gilded horology blueprint lines & grand chapter ring ticks
        ctx.strokeStyle = 'rgba(235, 190, 107, 0.06)';
        ctx.lineWidth = 1;
        for (let r = 80; r <= 560; r += 80) {
            ctx.beginPath();
            ctx.arc(820, 295, r, 0, Math.PI * 2);
            ctx.stroke();
        }
        for (let i = 0; i < 60; i++) {
            const a = (i / 60) * Math.PI * 2;
            const inner = i % 5 === 0 ? 196 : 204;
            ctx.strokeStyle = i % 5 === 0
                ? 'rgba(248, 223, 156, 0.28)'
                : 'rgba(212, 168, 88, 0.14)';
            ctx.lineWidth = i % 5 === 0 ? 2.2 : 1;
            ctx.beginPath();
            ctx.moveTo(820 + Math.cos(a) * inner, 295 + Math.sin(a) * inner);
            ctx.lineTo(820 + Math.cos(a) * 214, 295 + Math.sin(a) * 214);
            ctx.stroke();
        }

        // Cathedral crown overhead arch & lower brass plinth
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.24)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(640, 565, 535, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();

        const plinthGrad = ctx.createLinearGradient(0, 558, 0, 720);
        plinthGrad.addColorStop(0, '#3a2612');
        plinthGrad.addColorStop(1, '#120b05');
        ctx.fillStyle = plinthGrad;
        ctx.fillRect(108, 560, w - 216, 160);
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.22)';
        ctx.strokeRect(108, 560, w - 216, 160);

        this._grandHorologyStaticLayer = offscreen;
        return offscreen;
    }

    /**
     * Renders celebratory radial sunbeams, synchronized gold halos, and ember bursts
     * after completing The Grand Horology – Master of Time.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewState
     */
    _drawGrandFinaleCelebration(ctx, viewState) {
        const cx = 820;
        const cy = 295;
        const t = viewState.ambientTime;

        ctx.save();
        // Rotating imperial sunburst beams behind dial
        ctx.translate(cx, cy);
        for (let i = 0; i < 12; i++) {
            const angle = (i / 12) * Math.PI * 2 + t * 0.14;
            const beamAlpha = 0.06 + 0.04 * Math.sin(t * 2.2 + i);
            ctx.fillStyle = `rgba(248, 223, 156, ${beamAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 320, angle - 0.08, angle + 0.08);
            ctx.closePath();
            ctx.fill();
        }

        // Synchronized harmonic aura rings
        for (const [r, speed, alphaBase] of [
            [148, 2.0, 0.34],
            [208, -1.6, 0.28],
            [264, 1.2, 0.2],
        ]) {
            const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + r);
            ctx.strokeStyle = `rgba(255, 224, 138, ${(alphaBase + pulse * 0.22).toFixed(3)})`;
            ctx.lineWidth = 2.2;
            ctx.setLineDash([12, 8]);
            ctx.save();
            ctx.rotate(t * speed * 0.22);
            ctx.beginPath();
            ctx.arc(0, 0, r + pulse * 5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        ctx.setLineDash([]);

        // Orbiting celebration sparks around chamber dial
        for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2 + t * 0.75;
            const r = 135 + ((i * 29 + t * 36) % 145);
            const sx = Math.cos(a) * r;
            const sy = Math.sin(a) * r;
            const sparkAlpha = 0.35 + 0.55 * Math.abs(Math.sin(t * 3 + i));
            ctx.fillStyle = `rgba(255, 232, 160, ${sparkAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, 2.4 + (i % 3) * 0.8, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // Any active burst sparks from HazardSystem celebration
        ctx.save();
        for (const s of viewState.hazards?.sparks ?? []) {
            const alpha = Math.max(0, s.life / Math.max(0.01, s.maxLife));
            ctx.fillStyle = `rgba(255, 222, 128, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 3.2 * alpha + 1, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawWorkshopBackdrop(ctx) {
        const w = this.logicalWidth;
        const h = this.logicalHeight;
        const { centerX, centerY } = WATCH_LAYOUT;

        const bgGrad = ctx.createRadialGradient(centerX, centerY, 90, centerX, centerY, 760);
        bgGrad.addColorStop(0, PALETTE.bgBronze);
        bgGrad.addColorStop(0.55, PALETTE.bgMid);
        bgGrad.addColorStop(1, PALETTE.bgOuter);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // Faint horological drafting grid and concentric compass arcs
        ctx.save();
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.045)';
        ctx.lineWidth = 1;

        const gridStep = 48;
        for (let x = (w % gridStep) * 0.5; x < w; x += gridStep) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        for (let y = (h % gridStep) * 0.5; y < h; y += gridStep) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Compass construction rings around the pocketwatch
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.08)';
        for (const radius of [315, 390, 480]) {
            ctx.beginPath();
            ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Subtle radial drafting lines
        for (let i = 0; i < 12; i++) {
            const angle = (i * Math.PI) / 6;
            ctx.beginPath();
            ctx.moveTo(centerX + Math.cos(angle) * 285, centerY + Math.sin(angle) * 285);
            ctx.lineTo(centerX + Math.cos(angle) * 520, centerY + Math.sin(angle) * 520);
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawWatchCrownAndBow(ctx) {
        const { centerX, centerY, caseOuterRadius } = WATCH_LAYOUT;
        const stemTop = centerY - caseOuterRadius;

        ctx.save();
        // Pendant bow ring
        ctx.strokeStyle = PALETTE.brassMid;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.arc(centerX, stemTop - 32, 18, Math.PI * 0.88, Math.PI * 2.12);
        ctx.stroke();

        ctx.strokeStyle = PALETTE.goldHighlight;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(centerX, stemTop - 32, 20, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();

        // Stem neck
        const neckGrad = ctx.createLinearGradient(centerX - 14, 0, centerX + 14, 0);
        neckGrad.addColorStop(0, PALETTE.brassShadow);
        neckGrad.addColorStop(0.38, PALETTE.brassBright);
        neckGrad.addColorStop(0.68, PALETTE.brassMid);
        neckGrad.addColorStop(1, PALETTE.brassShadow);
        ctx.fillStyle = neckGrad;
        ctx.fillRect(centerX - 11, stemTop - 16, 22, 20);

        // Fluted winding crown
        const crownGrad = ctx.createLinearGradient(centerX - 24, 0, centerX + 24, 0);
        crownGrad.addColorStop(0, PALETTE.brassShadow);
        crownGrad.addColorStop(0.3, PALETTE.goldHighlight);
        crownGrad.addColorStop(0.7, PALETTE.brassMid);
        crownGrad.addColorStop(1, PALETTE.brassShadow);

        ctx.fillStyle = crownGrad;
        ctx.beginPath();
        ctx.roundRect(centerX - 22, stemTop - 30, 44, 18, 6);
        ctx.fill();

        ctx.strokeStyle = 'rgba(28, 18, 10, 0.7)';
        ctx.lineWidth = 1.5;
        for (let x = centerX - 16; x <= centerX + 16; x += 6.4) {
            ctx.beginPath();
            ctx.moveTo(x, stemTop - 29);
            ctx.lineTo(x, stemTop - 13);
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawWatchCaseAndBezel(ctx) {
        const { centerX, centerY, caseOuterRadius, caseBezelWidth } = WATCH_LAYOUT;

        ctx.save();
        // Drop shadow behind watch case
        ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 38;
        ctx.shadowOffsetY = 14;
        ctx.fillStyle = PALETTE.plateDark;
        ctx.beginPath();
        ctx.arc(centerX, centerY, caseOuterRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Outer metallic gold-brass bezel
        const bezelGrad = ctx.createLinearGradient(
            centerX - caseOuterRadius,
            centerY - caseOuterRadius,
            centerX + caseOuterRadius,
            centerY + caseOuterRadius
        );
        bezelGrad.addColorStop(0, PALETTE.goldHighlight);
        bezelGrad.addColorStop(0.25, PALETTE.brassMid);
        bezelGrad.addColorStop(0.55, PALETTE.brassShadow);
        bezelGrad.addColorStop(0.8, PALETTE.brassBright);
        bezelGrad.addColorStop(1, '#3e2912');

        ctx.fillStyle = bezelGrad;
        ctx.beginPath();
        ctx.arc(centerX, centerY, caseOuterRadius, 0, Math.PI * 2);
        ctx.fill();

        // Inner stepped bezel shadow
        const innerRadius = caseOuterRadius - caseBezelWidth;
        const innerStep = ctx.createRadialGradient(
            centerX,
            centerY,
            innerRadius - 10,
            centerX,
            centerY,
            caseOuterRadius - 4
        );
        innerStep.addColorStop(0, '#120b07');
        innerStep.addColorStop(0.7, '#6b4a1e');
        innerStep.addColorStop(1, 'rgba(248, 223, 156, 0.35)');

        ctx.strokeStyle = innerStep;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(centerX, centerY, innerRadius + 2, 0, Math.PI * 2);
        ctx.stroke();

        // Fine filigree rim lines
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(centerX, centerY, caseOuterRadius - 4, 0, Math.PI * 2);
        ctx.stroke();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawMovementPlate(ctx) {
        const { centerX, centerY, movementRadius } = WATCH_LAYOUT;

        ctx.save();
        ctx.beginPath();
        ctx.arc(centerX, centerY, movementRadius, 0, Math.PI * 2);
        ctx.clip();

        // Dark bronze recessed base plate
        const plateGrad = ctx.createRadialGradient(
            centerX - 45,
            centerY - 55,
            24,
            centerX,
            centerY,
            movementRadius
        );
        plateGrad.addColorStop(0, '#332215');
        plateGrad.addColorStop(0.55, '#1e140c');
        plateGrad.addColorStop(1, '#100a06');
        ctx.fillStyle = plateGrad;
        ctx.fillRect(
            centerX - movementRadius,
            centerY - movementRadius,
            movementRadius * 2,
            movementRadius * 2
        );

        // Perlage (circular watchmaker graining) texture
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.05)';
        ctx.lineWidth = 1;
        for (let ring = 28; ring < movementRadius; ring += 26) {
            const count = Math.max(8, Math.round((ring * Math.PI * 2) / 26));
            for (let i = 0; i < count; i++) {
                const a = (i / count) * Math.PI * 2;
                ctx.beginPath();
                ctx.arc(
                    centerX + Math.cos(a) * ring,
                    centerY + Math.sin(a) * ring,
                    12,
                    0,
                    Math.PI * 2
                );
                ctx.stroke();
            }
        }

        // Recessed inner ring bevel
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(centerX, centerY, movementRadius - 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawChapterRing(ctx) {
        const { centerX, centerY, chapterRingOuter, chapterRingInner } = WATCH_LAYOUT;
        const midRadius = (chapterRingOuter + chapterRingInner) * 0.5;

        ctx.save();
        // Dark bronze chapter band
        ctx.strokeStyle = '#19100a';
        ctx.lineWidth = chapterRingOuter - chapterRingInner;
        ctx.beginPath();
        ctx.arc(centerX, centerY, midRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Inner & outer brass ring borders
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.52)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(centerX, centerY, chapterRingOuter, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(centerX, centerY, chapterRingInner, 0, Math.PI * 2);
        ctx.stroke();

        // 60 minute / second ticks and 12 primary hour markers
        for (let i = 0; i < 60; i++) {
            const angle = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
            const isMajor = i % 5 === 0;
            const r1 = chapterRingInner + 3;
            const r2 = isMajor ? chapterRingOuter - 3 : chapterRingInner + 9;

            ctx.strokeStyle = isMajor ? PALETTE.goldHighlight : 'rgba(229, 190, 107, 0.45)';
            ctx.lineWidth = isMajor ? 2.4 : 1;
            ctx.beginPath();
            ctx.moveTo(centerX + Math.cos(angle) * r1, centerY + Math.sin(angle) * r1);
            ctx.lineTo(centerX + Math.cos(angle) * r2, centerY + Math.sin(angle) * r2);
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} clockTime
     * @param {number} targetLayer
     */
    _drawGearLayer(ctx, clockTime, targetLayer) {
        for (const gear of WATCH_LAYOUT.gears) {
            if (gear.layer !== targetLayer) {
                continue;
            }
            const angle = clockTime * gear.speed;
            this._drawGear(ctx, gear, angle);
        }
    }

    /**
     * Draws a spoked antique metallic gear with chamfered rim and trapezoidal teeth.
     * @param {CanvasRenderingContext2D} ctx
     * @param {typeof WATCH_LAYOUT.gears[number]} gear
     * @param {number} angle
     */
    _drawGear(ctx, gear, angle) {
        const palette = GEAR_TONES[gear.tone] ?? GEAR_TONES.brass;
        const { x, y, outerRadius, innerRadius, teeth, toothDepth, spokes } = gear;
        const rootRadius = outerRadius - toothDepth;
        const rimInnerRadius = rootRadius * 0.78;
        const hubRadius = innerRadius * 1.45;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);

        // Soft drop shadow for depth separation
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;

        // Gear teeth silhouette
        ctx.beginPath();
        const step = (Math.PI * 2) / teeth;
        for (let i = 0; i < teeth; i++) {
            const baseAngle = i * step;
            const a0 = baseAngle;
            const a1 = baseAngle + step * 0.18;
            const a2 = baseAngle + step * 0.48;
            const a3 = baseAngle + step * 0.66;

            if (i === 0) {
                ctx.moveTo(Math.cos(a0) * rootRadius, Math.sin(a0) * rootRadius);
            } else {
                ctx.lineTo(Math.cos(a0) * rootRadius, Math.sin(a0) * rootRadius);
            }
            ctx.lineTo(Math.cos(a1) * outerRadius, Math.sin(a1) * outerRadius);
            ctx.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
            ctx.lineTo(Math.cos(a3) * rootRadius, Math.sin(a3) * rootRadius);
        }
        ctx.closePath();

        // Cut out spaces between spokes using evenodd winding rule
        const spokeSpan = (Math.PI * 2) / spokes;
        const halfGap = spokeSpan * 0.34;
        for (let s = 0; s < spokes; s++) {
            const mid = s * spokeSpan;
            const start = mid - halfGap;
            const end = mid + halfGap;
            ctx.moveTo(Math.cos(start) * rimInnerRadius, Math.sin(start) * rimInnerRadius);
            ctx.arc(0, 0, rimInnerRadius, start, end, false);
            ctx.lineTo(Math.cos(end) * hubRadius, Math.sin(end) * hubRadius);
            ctx.arc(0, 0, hubRadius, end, start, true);
            ctx.closePath();
        }

        // Center bore hole
        ctx.moveTo(innerRadius, 0);
        ctx.arc(0, 0, innerRadius, 0, Math.PI * 2, true);

        const grad = ctx.createLinearGradient(-outerRadius, -outerRadius, outerRadius, outerRadius);
        grad.addColorStop(0, palette.light);
        grad.addColorStop(0.45, palette.mid);
        grad.addColorStop(1, palette.dark);
        ctx.fillStyle = grad;
        ctx.fill('evenodd');
        ctx.restore();

        // Highlight rim ring
        ctx.strokeStyle = palette.rim;
        ctx.globalAlpha = 0.52;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, (rootRadius + rimInnerRadius) * 0.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
    }

    /**
     * Draws decorative chamfered brass watch bridges with engraved horology text.
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawMovementBridges(ctx) {
        const { centerX, centerY } = WATCH_LAYOUT;

        ctx.save();
        // Upper curved mainplate bridge
        const bridgeGrad = ctx.createLinearGradient(centerX - 180, centerY - 170, centerX + 180, centerY - 60);
        bridgeGrad.addColorStop(0, '#5a3d1a');
        bridgeGrad.addColorStop(0.35, '#8f672c');
        bridgeGrad.addColorStop(0.65, '#b6863d');
        bridgeGrad.addColorStop(1, '#4b3214');

        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;

        ctx.fillStyle = bridgeGrad;
        ctx.beginPath();
        ctx.moveTo(centerX - 184, centerY - 102);
        ctx.quadraticCurveTo(centerX, centerY - 196, centerX + 184, centerY - 102);
        ctx.lineTo(centerX + 148, centerY - 58);
        ctx.quadraticCurveTo(centerX, centerY - 122, centerX - 148, centerY - 58);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.45)';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        // Engraved movement inscription
        ctx.fillStyle = 'rgba(248, 223, 156, 0.72)';
        ctx.font = '600 10.5px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HOROLOGY PANTOGRAPH  ·  CALIBER I', centerX, centerY - 116);
        ctx.restore();
    }

    /**
     * Draws an oscillating hairspring balance wheel at the bottom of the movement.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} clockTime
     */
    _drawBalanceWheel(ctx, clockTime) {
        const { x, y, radius, amplitude, frequency } = WATCH_LAYOUT.balanceWheel;
        const oscAngle = Math.sin(clockTime * frequency) * amplitude;

        ctx.save();
        ctx.translate(x, y);

        // Delicate spiral hairspring
        ctx.strokeStyle = 'rgba(111, 164, 216, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const turns = 3.5;
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const r = 6 + t * (radius * 0.56);
            const a = t * turns * Math.PI * 2 + oscAngle * 0.35;
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (i === 0) {
                ctx.moveTo(px, py);
            } else {
                ctx.lineTo(px, py);
            }
        }
        ctx.stroke();

        // Rotating balance rim and timing weights
        ctx.rotate(oscAngle);
        ctx.strokeStyle = PALETTE.goldHighlight;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = PALETTE.brassMid;
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
            ctx.stroke();
        }

        // Balance rim timing screws
        ctx.fillStyle = PALETTE.goldHighlight;
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * (radius + 2), Math.sin(a) * (radius + 2), 1.8, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    /**
     * Draws a small central brass bridge cap framing the main center wheel arbor.
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawCenterBridgeCap(ctx) {
        const { centerX, centerY } = WATCH_LAYOUT;

        ctx.save();
        const grad = ctx.createLinearGradient(centerX - 30, centerY - 22, centerX + 30, centerY + 22);
        grad.addColorStop(0, PALETTE.brassBright);
        grad.addColorStop(0.5, PALETTE.brassMid);
        grad.addColorStop(1, PALETTE.brassShadow);

        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(centerX - 24, centerY - 14, 48, 28, 14);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawJewels(ctx) {
        for (const jewel of WATCH_LAYOUT.jewels) {
            const { x, y, radius } = jewel;
            ctx.save();

            // Gold chaton bezel
            ctx.fillStyle = PALETTE.brassBright;
            ctx.beginPath();
            ctx.arc(x, y, radius + 2.5, 0, Math.PI * 2);
            ctx.fill();

            // Ruby jewel core
            const rubyGrad = ctx.createRadialGradient(
                x - radius * 0.3,
                y - radius * 0.3,
                1,
                x,
                y,
                radius
            );
            rubyGrad.addColorStop(0, PALETTE.rubyGlow);
            rubyGrad.addColorStop(0.55, PALETTE.rubyCore);
            rubyGrad.addColorStop(1, '#580918');

            ctx.fillStyle = rubyGrad;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();

            // Specular pinpoint
            ctx.fillStyle = 'rgba(255, 235, 240, 0.85)';
            ctx.beginPath();
            ctx.arc(x - radius * 0.32, y - radius * 0.32, Math.max(1.2, radius * 0.22), 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawScrews(ctx) {
        for (const screw of WATCH_LAYOUT.screws) {
            const { x, y, radius, angle } = screw;
            ctx.save();
            ctx.translate(x, y);

            // Chamfered brass counter-sink
            ctx.fillStyle = 'rgba(235, 196, 114, 0.35)';
            ctx.beginPath();
            ctx.arc(0, 0, radius + 1.8, 0, Math.PI * 2);
            ctx.fill();

            // Blued steel screw head
            const screwGrad = ctx.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, radius);
            screwGrad.addColorStop(0, PALETTE.bluedSteelHighlight);
            screwGrad.addColorStop(0.65, PALETTE.bluedSteel);
            screwGrad.addColorStop(1, '#14273e');
            ctx.fillStyle = screwGrad;
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
            ctx.fill();

            // Screw slot
            ctx.rotate(angle);
            ctx.strokeStyle = '#0d1622';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-radius * 0.78, 0);
            ctx.lineTo(radius * 0.78, 0);
            ctx.stroke();

            ctx.restore();
        }
    }

    /**
     * Draws animated hour, minute, and sweep second hands over the dial.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} clockTime
     */
    _drawClockHands(ctx, clockTime) {
        const { centerX, centerY, clockHands } = WATCH_LAYOUT;
        const watchSeconds = clockHands.initialTimeOffsetSeconds + clockTime;

        const secondAngle = ((watchSeconds % 60) / 60) * Math.PI * 2 - Math.PI * 0.5;
        const minuteAngle = (((watchSeconds / 60) % 60) / 60) * Math.PI * 2 - Math.PI * 0.5;
        const hourAngle = (((watchSeconds / 3600) % 12) / 12) * Math.PI * 2 - Math.PI * 0.5;

        ctx.save();
        ctx.translate(centerX, centerY);

        // Hour hand (antique burnished gold)
        ctx.save();
        ctx.rotate(hourAngle);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = PALETTE.brassBright;
        ctx.strokeStyle = PALETTE.brassShadow;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-18, -4);
        ctx.lineTo(clockHands.hourLength * 0.72, -3.5);
        ctx.lineTo(clockHands.hourLength, 0);
        ctx.lineTo(clockHands.hourLength * 0.72, 3.5);
        ctx.lineTo(-18, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Minute hand (slender golden lance)
        ctx.save();
        ctx.rotate(minuteAngle);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2.5;
        ctx.fillStyle = PALETTE.goldHighlight;
        ctx.strokeStyle = PALETTE.brassShadow;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-22, -2.8);
        ctx.lineTo(clockHands.minuteLength * 0.8, -2.2);
        ctx.lineTo(clockHands.minuteLength, 0);
        ctx.lineTo(clockHands.minuteLength * 0.8, 2.2);
        ctx.lineTo(-22, 2.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Sweep second hand (blued steel with gold counterweight)
        ctx.save();
        ctx.rotate(secondAngle);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.strokeStyle = PALETTE.bluedSteelHighlight;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-clockHands.secondTail, 0);
        ctx.lineTo(clockHands.secondLength, 0);
        ctx.stroke();

        ctx.fillStyle = PALETTE.brassBright;
        ctx.beginPath();
        ctx.arc(-clockHands.secondTail * 0.65, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Central golden pinion cap anchoring the hands
        ctx.fillStyle = PALETTE.goldHighlight;
        ctx.beginPath();
        ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.rubyCore;
        ctx.beginPath();
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    /**
     * Gentle pulsing warm golden illumination across the watch center.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} ambientTime
     */
    _drawAtmosphericGlow(ctx, ambientTime) {
        const { centerX, centerY, caseOuterRadius } = WATCH_LAYOUT;
        const glowAlpha = 0.08 + Math.sin(ambientTime * 1.1) * 0.025;

        const glow = ctx.createRadialGradient(
            centerX,
            centerY - 24,
            18,
            centerX,
            centerY,
            caseOuterRadius * 1.15
        );
        glow.addColorStop(0, `rgba(248, 223, 156, ${glowAlpha * 1.35})`);
        glow.addColorStop(0.55, `rgba(212, 162, 74, ${glowAlpha * 0.55})`);
        glow.addColorStop(1, 'rgba(212, 162, 74, 0)');

        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
    }

    /**
     * Subtle curved crystal glass reflection across the pocketwatch dial.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} ambientTime
     */
    _drawCrystalSheen(ctx, ambientTime) {
        const { centerX, centerY, chapterRingOuter } = WATCH_LAYOUT;
        const pulse = 0.055 + Math.sin(ambientTime * 0.9) * 0.015;

        ctx.save();
        ctx.beginPath();
        ctx.arc(centerX, centerY, chapterRingOuter, 0, Math.PI * 2);
        ctx.clip();

        const sheenGrad = ctx.createLinearGradient(
            centerX - chapterRingOuter,
            centerY - chapterRingOuter,
            centerX + chapterRingOuter * 0.4,
            centerY + chapterRingOuter * 0.4
        );
        sheenGrad.addColorStop(0, `rgba(255, 240, 200, ${pulse * 1.4})`);
        sheenGrad.addColorStop(0.45, `rgba(255, 232, 178, ${pulse * 0.4})`);
        sheenGrad.addColorStop(0.5, 'rgba(255, 232, 178, 0)');
        ctx.fillStyle = sheenGrad;
        ctx.fillRect(
            centerX - chapterRingOuter,
            centerY - chapterRingOuter,
            chapterRingOuter * 2,
            chapterRingOuter * 2
        );
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} ambientTime
     */
    _drawDustMotes(ctx, ambientTime) {
        ctx.save();
        for (const mote of this._motes) {
            const y = ((mote.y + ambientTime * mote.speedY) % this.logicalHeight + this.logicalHeight) % this.logicalHeight;
            const x = mote.x + Math.sin(ambientTime * 0.8 + mote.driftPhase) * 14;
            const shimmer = 0.72 + Math.sin(ambientTime * 1.6 + mote.driftPhase) * 0.28;
            ctx.fillStyle = `rgba(248, 223, 156, ${mote.alpha * shimmer})`;
            ctx.beginPath();
            ctx.arc(x, y, mote.radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    _getVignetteLayer() {
        if (this._vignetteLayer) {
            return this._vignetteLayer;
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = this.logicalWidth;
        offscreen.height = this.logicalHeight;
        const vctx = offscreen.getContext('2d');
        if (vctx) {
            const { centerX, centerY } = WATCH_LAYOUT;
            const vignette = vctx.createRadialGradient(centerX, centerY, 220, centerX, centerY, 740);
            vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
            vignette.addColorStop(1, PALETTE.vignetteDark);
            vctx.fillStyle = vignette;
            vctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
        }
        this._vignetteLayer = offscreen;
        return offscreen;
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawVignette(ctx) {
        ctx.drawImage(this._getVignetteLayer(), 0, 0);
    }

    /**
     * Subtle brass watchmaker reticle showing mouse position and click readiness.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, isDown: boolean }} pointer
     */
    _drawPointerReticle(ctx, pointer) {
        const radius = pointer.isDown ? 11 : 15;
        ctx.save();
        ctx.translate(pointer.x, pointer.y);

        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
        glow.addColorStop(0, pointer.isDown ? 'rgba(248, 223, 156, 0.24)' : 'rgba(233, 197, 118, 0.12)');
        glow.addColorStop(1, 'rgba(233, 197, 118, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = pointer.isDown ? PALETTE.goldHighlight : 'rgba(233, 197, 118, 0.65)';
        ctx.lineWidth = pointer.isDown ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = pointer.isDown ? PALETTE.rubyGlow : PALETTE.goldHighlight;
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    /**
     * Renders the miniature reference blueprint plaque, enlarged target drawing area,
     * coverage highlights, and color-coded player trace strokes.
     * @param {CanvasRenderingContext2D} ctx
     * @param {ReturnType<import('./tracing.js').TracingEngine['getRenderState']>} tracing
     * @param {number} ambientTime
     */
    _drawBlueprintAndTracing(ctx, tracing, ambientTime) {
        const {
            blueprint,
            strokes,
            drawingActive,
            completedSections = [],
            activeSectionIndex = 0,
        } = tracing;
        const { miniCenter, miniRadius, targetCenter, targetRadius } = blueprint;

        ctx.save();

        // 1. Miniature reference blueprint plaque on the input side
        const miniPad = 18;
        const miniBoxSize = (miniRadius + miniPad) * 2;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 10, 6, 0.76)';
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(
            miniCenter.x - miniBoxSize * 0.5,
            miniCenter.y - miniBoxSize * 0.5,
            miniBoxSize,
            miniBoxSize,
            10
        );
        ctx.fill();
        ctx.stroke();

        // Locked & upcoming Finale sections on miniature preview
        if (completedSections.length > 0) {
            ctx.strokeStyle = 'rgba(123, 224, 160, 0.55)';
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (const sec of completedSections) {
                this._strokePolylines(ctx, sec.miniPolylines);
            }
        }
        if (Array.isArray(blueprint.sections)) {
            ctx.strokeStyle = 'rgba(229, 190, 107, 0.2)';
            ctx.lineWidth = 1.2;
            for (let idx = activeSectionIndex + 1; idx < blueprint.sections.length; idx++) {
                this._strokePolylines(ctx, blueprint.sections[idx].miniPolylines);
            }
        }

        // Active miniature reference lines
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.88)';
        ctx.lineWidth = 2.1;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        this._strokePolylines(ctx, blueprint.miniPolylines);

        const miniTitle = Array.isArray(blueprint.sections)
            ? `MINIATURE · SEC ${activeSectionIndex + 1}/${blueprint.sections.length}`
            : 'MINIATURE BLUEPRINT';
        this._drawCanvasTag(
            ctx,
            miniCenter.x,
            miniCenter.y - miniBoxSize * 0.5 - 12,
            miniTitle
        );
        ctx.restore();

        // 2. Enlarged target drawing area on the watch dial
        const targetPad = 24;
        const targetBoxSize = (targetRadius + targetPad) * 2;
        ctx.save();
        ctx.fillStyle = 'rgba(13, 9, 6, 0.52)';
        ctx.strokeStyle = drawingActive
            ? 'rgba(248, 223, 156, 0.55)'
            : 'rgba(111, 164, 216, 0.36)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(
            targetCenter.x - targetBoxSize * 0.5,
            targetCenter.y - targetBoxSize * 0.5,
            targetBoxSize,
            targetBoxSize,
            14
        );
        ctx.fill();
        ctx.stroke();

        // Previously completed Finale sections locked onto target wall
        if (completedSections.length > 0) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (const sec of completedSections) {
                ctx.strokeStyle = 'rgba(235, 202, 122, 0.38)';
                ctx.lineWidth = 2.4;
                this._strokePolylines(ctx, sec.targetPolylines);

                ctx.strokeStyle = 'rgba(123, 224, 160, 0.78)';
                ctx.lineWidth = 3.2;
                this._strokeRawPointArrays(ctx, sec.strokes);
            }
            ctx.restore();
        }

        // Upcoming locked Finale sections previewed faintly
        if (Array.isArray(blueprint.sections)) {
            ctx.save();
            ctx.setLineDash([4, 8]);
            ctx.strokeStyle = 'rgba(111, 164, 216, 0.16)';
            ctx.lineWidth = 1.4;
            for (let idx = activeSectionIndex + 1; idx < blueprint.sections.length; idx++) {
                this._strokePolylines(ctx, blueprint.sections[idx].targetPolylines);
            }
            ctx.restore();
        }

        // Dashed active target guide path
        ctx.setLineDash([7, 6]);
        ctx.strokeStyle = 'rgba(111, 164, 216, 0.52)';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        this._strokePolylines(ctx, blueprint.targetPolylines);
        ctx.setLineDash([]);

        // Covered vs missing target reference sample nodes
        const pulse = 0.7 + Math.sin(ambientTime * 3.5) * 0.15;
        for (const sample of blueprint.targetSamples) {
            if (sample.covered) {
                ctx.fillStyle = `rgba(123, 224, 160, ${(0.72 * pulse).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(sample.x, sample.y, 2.7, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillStyle = 'rgba(111, 164, 216, 0.30)';
                ctx.beginPath();
                ctx.arc(sample.x, sample.y, 1.6, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        const activeMeta = Array.isArray(blueprint.sections)
            ? blueprint.sections[activeSectionIndex]
            : null;
        const targetLabel = activeMeta
            ? `${activeMeta.title.toUpperCase()} · ${blueprint.recommendedScale.toFixed(2)}×`
            : `TARGET WALL · ${blueprint.recommendedScale.toFixed(2)}×`;
        this._drawCanvasTag(
            ctx,
            targetCenter.x,
            targetCenter.y - targetBoxSize * 0.5 - 12,
            targetLabel
        );
        ctx.restore();

        // 3. Player's recorded output strokes colored by live accuracy
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const stroke of strokes) {
            for (let i = 1; i < stroke.length; i++) {
                const a = stroke[i - 1];
                const b = stroke[i];
                if (b.status === 'accurate') {
                    ctx.strokeStyle = 'rgba(123, 224, 160, 0.92)';
                    ctx.lineWidth = 4;
                } else if (b.status === 'near') {
                    ctx.strokeStyle = 'rgba(235, 179, 82, 0.88)';
                    ctx.lineWidth = 3.8;
                } else {
                    ctx.strokeStyle = 'rgba(232, 92, 92, 0.88)';
                    ctx.lineWidth = 3.4;
                }
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
        }
        ctx.restore();

        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Array<{ points: Array<{ x: number, y: number }> }>} polylines
     */
    _strokePolylines(ctx, polylines) {
        for (const poly of polylines) {
            const pts = poly.points;
            if (pts.length < 2) {
                continue;
            }
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();
        }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Array<Array<{ x: number, y: number }>>} strokes
     */
    _strokeRawPointArrays(ctx, strokes) {
        for (const pts of strokes) {
            if (pts.length < 2) {
                continue;
            }
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();
        }
    }

    /**
     * Renders the Phase 03 antique brass pantograph linkage, trails,
     * pivot joints, anchor pedestal, miniature input control, and enlarged output nib.
     * @param {CanvasRenderingContext2D} ctx
     * @param {ReturnType<import('./pantograph.js').PantographEngine['getRenderState']>} pantograph
     * @param {number} ambientTime
     * @param {boolean} [drawingActive=false]
     */
    _drawPantograph(
        ctx,
        pantograph,
        ambientTime,
        drawingActive = false,
        hazards = null,
        excessiveDeviation = false
    ) {
        const { anchor, input, output, reachLimits } = pantograph;

        ctx.save();
        if (hazards?.enabled && hazards.collisionCooldown > 0) {
            const blink = 0.65 + Math.sin(ambientTime * 24) * 0.3;
            ctx.globalAlpha = blink;
        }

        // 1. Subtle reach boundary arcs around anchor
        ctx.save();
        ctx.setLineDash([5, 7]);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = pantograph.isConstrained
            ? 'rgba(240, 120, 92, 0.36)'
            : 'rgba(229, 190, 107, 0.14)';

        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, reachLimits.minReach, -Math.PI * 0.45, Math.PI * 0.35);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, reachLimits.maxReach, -Math.PI * 0.45, Math.PI * 0.35);
        ctx.stroke();

        // Homothety alignment ray (Anchor -> Input -> Output)
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.22)';
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(output.x, output.y);
        ctx.stroke();
        ctx.restore();

        // 2. Miniature input & enlarged output drafting trails
        this._drawPantographTrail(ctx, pantograph.inputTrail, '229, 190, 107', 1.8);
        this._drawPantographTrail(ctx, pantograph.outputTrail, '111, 164, 216', 2.4);

        // 3. Draw secondary struts first, then primary graduated brass arms
        for (const arm of pantograph.arms) {
            if (arm.kind === 'secondary') {
                this._drawPantographArm(ctx, arm);
            }
        }
        for (const arm of pantograph.arms) {
            if (arm.kind === 'primary') {
                this._drawPantographArm(ctx, arm);
            }
        }

        // 4. Pivot joints, relay hubs, and anchor pedestal
        const submergedNodes = new Set(hazards?.enabled ? (hazards.water?.submergedNodeIds ?? []) : []);
        for (const joint of pantograph.joints) {
            const isSubmerged = submergedNodes.has(joint.id);
            if (joint.role === 'anchor') {
                this._drawPantographAnchor(ctx, joint);
            } else if (joint.role === 'relay') {
                this._drawPantographRelay(ctx, joint, isSubmerged);
            } else if (joint.role === 'elbow' || joint.role === 'pivot') {
                this._drawPantographPivot(ctx, joint, joint.role === 'elbow', isSubmerged);
            }
        }

        // 5. Miniature input point & enlarged output point
        this._drawPantographInputHandle(ctx, input, pantograph.isHovered, pantograph.isDragging, ambientTime);
        if (hazards?.enabled && hazards.water?.inputSubmerged) {
            const pulse = 0.5 + 0.5 * Math.sin(ambientTime * 14);
            ctx.save();
            ctx.strokeStyle = `rgba(122, 219, 240, ${(0.55 + pulse * 0.4).toFixed(3)})`;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(input.x, input.y, 24 + pulse * 4, 0, Math.PI * 2);
            ctx.stroke();
            this._drawCanvasTag(ctx, input.x, input.y - 32, 'SUBMERGED — LIFT UP');
            ctx.restore();
        }
        this._drawPantographOutputNib(
            ctx,
            output,
            pantograph.scale,
            pantograph.isDragging,
            ambientTime,
            drawingActive,
            excessiveDeviation
        );

        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Array<{ x: number, y: number }>} points
     * @param {string} rgb
     * @param {number} width
     */
    _drawPantographTrail(ctx, points, rgb, width) {
        if (points.length < 2) {
            return;
        }
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < points.length; i++) {
            const alpha = (i / points.length) * 0.58;
            ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = width * (0.45 + 0.55 * (i / points.length));
            ctx.beginPath();
            ctx.moveTo(points[i - 1].x, points[i - 1].y);
            ctx.lineTo(points[i].x, points[i].y);
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * Renders a metallic brass linkage arm with beveled edges and optional scale ticks.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ from: { x: number, y: number }, to: { x: number, y: number }, kind: string, graduated: boolean }} arm
     */
    _drawPantographArm(ctx, arm) {
        const dx = arm.to.x - arm.from.x;
        const dy = arm.to.y - arm.from.y;
        const length = Math.hypot(dx, dy);
        if (length < 1e-3) {
            return;
        }

        const angle = Math.atan2(dy, dx);
        const isPrimary = arm.kind === 'primary';
        const halfWidth = isPrimary ? 8.5 : 5.5;

        ctx.save();
        ctx.translate(arm.from.x, arm.from.y);
        ctx.rotate(angle);

        // Drop shadow for mechanical layering
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 9;
        ctx.shadowOffsetY = 4;

        const armGrad = ctx.createLinearGradient(0, -halfWidth, 0, halfWidth);
        if (isPrimary) {
            armGrad.addColorStop(0, PALETTE.goldHighlight);
            armGrad.addColorStop(0.28, PALETTE.brassMid);
            armGrad.addColorStop(0.75, '#7a5422');
            armGrad.addColorStop(1, '#3b260d');
        } else {
            armGrad.addColorStop(0, '#dcb267');
            armGrad.addColorStop(0.4, '#8d6229');
            armGrad.addColorStop(1, '#472f12');
        }

        ctx.fillStyle = armGrad;
        ctx.beginPath();
        ctx.roundRect(-halfWidth, -halfWidth, length + halfWidth * 2, halfWidth * 2, halfWidth);
        ctx.fill();
        ctx.restore();

        // Chamfered edge highlight
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-halfWidth, -halfWidth, length + halfWidth * 2, halfWidth * 2, halfWidth);
        ctx.stroke();

        // Recessed center slot
        if (length > 48) {
            ctx.strokeStyle = 'rgba(18, 11, 6, 0.65)';
            ctx.lineWidth = isPrimary ? 3.2 : 2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(18, 0);
            ctx.lineTo(length - 18, 0);
            ctx.stroke();
        }

        // Graduated scale markings along primary arms
        if (arm.graduated && length > 60) {
            ctx.strokeStyle = 'rgba(248, 223, 156, 0.42)';
            ctx.lineWidth = 1;
            const step = 24;
            for (let d = 24; d <= length - 24; d += step) {
                const tickLen = d % 72 === 0 ? 4.5 : 2.5;
                ctx.beginPath();
                ctx.moveTo(d, -halfWidth + 1);
                ctx.lineTo(d, -halfWidth + 1 + tickLen);
                ctx.stroke();
            }
        }

        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} anchor
     */
    _drawPantographAnchor(ctx, anchor) {
        ctx.save();
        ctx.translate(anchor.x, anchor.y);

        // Heavy bolted brass baseplate
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        const baseGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, 20);
        baseGrad.addColorStop(0, PALETTE.goldHighlight);
        baseGrad.addColorStop(0.55, PALETTE.brassMid);
        baseGrad.addColorStop(1, '#4c3214');
        ctx.fillStyle = baseGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Mounting screws around baseplate
        ctx.fillStyle = PALETTE.bluedSteel;
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + Math.PI * 0.25;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * 12, Math.sin(a) * 12, 2.1, 0, Math.PI * 2);
            ctx.fill();
        }

        // Ruby center bearing
        ctx.fillStyle = PALETTE.rubyCore;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.rubyGlow;
        ctx.beginPath();
        ctx.arc(-1.6, -1.6, 1.8, 0, Math.PI * 2);
        ctx.fill();

        this._drawCanvasTag(ctx, 0, 31, 'ANCHOR');
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} joint
     * @param {boolean} isElbow
     * @param {boolean} [isSubmerged=false]
     */
    _drawPantographPivot(ctx, joint, isElbow, isSubmerged = false) {
        const isActive = joint.active !== false && !isSubmerged;
        const radius = isElbow ? 10 : 7.5;
        ctx.save();
        ctx.translate(joint.x, joint.y);

        // Active elbows and 5-node spine control nodes emit a warm highlight ring
        if (isSubmerged) {
            ctx.strokeStyle = 'rgba(122, 219, 240, 0.8)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 4.2, 0, Math.PI * 2);
            ctx.stroke();
        } else if (isActive && isElbow) {
            ctx.strokeStyle = 'rgba(248, 223, 156, 0.45)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 3.5, 0, Math.PI * 2);
            ctx.stroke();
        } else if (isActive && !isElbow) {
            ctx.strokeStyle = 'rgba(130, 212, 232, 0.65)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 3.2, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Brass collar (bright when active, subdued bronze when passive/inactive)
        ctx.fillStyle = isActive ? PALETTE.brassBright : '#7a5e3b';
        ctx.strokeStyle = isActive ? '#3b260d' : '#261a0c';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Blued steel center pin (matte dark when inactive)
        ctx.fillStyle = isActive ? PALETTE.bluedSteel : '#334354';
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#0e1826';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-radius * 0.38, -radius * 0.12);
        ctx.lineTo(radius * 0.38, radius * 0.12);
        ctx.stroke();

        ctx.restore();
    }

    /**
     * Renders an articulated relay hub on the 3-node and higher pantographs.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, active?: boolean }} joint
     * @param {boolean} [isSubmerged=false]
     */
    _drawPantographRelay(ctx, joint, isSubmerged = false) {
        const isActive = joint.active !== false && !isSubmerged;
        ctx.save();
        ctx.translate(joint.x, joint.y);

        if (isSubmerged) {
            ctx.strokeStyle = 'rgba(122, 219, 240, 0.85)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(0, 0, 17, 0, Math.PI * 2);
            ctx.stroke();
        } else if (isActive) {
            ctx.strokeStyle = 'rgba(123, 224, 160, 0.55)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.fillStyle = isActive ? PALETTE.goldHighlight : '#7a5e3b';
        ctx.strokeStyle = '#3b260d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isActive ? PALETTE.rubyCore : '#4a2b31';
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();

        if (isActive) {
            ctx.fillStyle = PALETTE.rubyGlow;
            ctx.beginPath();
            ctx.arc(-1.5, -1.5, 1.8, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    /**
     * Renders the miniature input control stylus with active hover/drag feedback.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} input
     * @param {boolean} isHovered
     * @param {boolean} isDragging
     * @param {number} ambientTime
     */
    _drawPantographInputHandle(ctx, input, isHovered, isDragging, ambientTime) {
        const pulse = 1 + Math.sin(ambientTime * 4) * 0.08;
        const haloRadius = isDragging ? 24 : isHovered ? 21 : 17 * pulse;

        ctx.save();
        ctx.translate(input.x, input.y);

        // Interactive glow halo
        const haloAlpha = isDragging ? 0.38 : isHovered ? 0.26 : 0.16;
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, haloRadius + 8);
        glow.addColorStop(0, `rgba(248, 223, 156, ${haloAlpha})`);
        glow.addColorStop(1, 'rgba(248, 223, 156, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, haloRadius + 8, 0, Math.PI * 2);
        ctx.fill();

        // Outer control ring
        ctx.strokeStyle = isDragging ? '#ffffff' : isHovered ? PALETTE.goldHighlight : PALETTE.brassBright;
        ctx.lineWidth = isDragging ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, haloRadius * 0.72, 0, Math.PI * 2);
        ctx.stroke();

        // Stylus knob
        const knobGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8.5);
        knobGrad.addColorStop(0, '#fff2c9');
        knobGrad.addColorStop(0.55, PALETTE.brassBright);
        knobGrad.addColorStop(1, PALETTE.brassShadow);
        ctx.fillStyle = knobGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#1b1108';
        ctx.beginPath();
        ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();

        this._drawCanvasTag(ctx, 0, 27, isDragging ? 'INPUT · ACTIVE' : 'INPUT (1×)');
        ctx.restore();
    }

    /**
     * Renders the enlarged output tracing nib and scale readout badge.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} output
     * @param {number} scale
     * @param {boolean} isDragging
     * @param {number} ambientTime
     * @param {boolean} [drawingActive=false]
     */
    _drawPantographOutputNib(
        ctx,
        output,
        scale,
        isDragging,
        ambientTime,
        drawingActive = false,
        excessiveDeviation = false
    ) {
        const ringRadius = drawingActive
            ? 18 + Math.sin(ambientTime * 8) * 2.5
            : isDragging
                ? 17
                : 15;

        ctx.save();
        ctx.translate(output.x, output.y);

        if (excessiveDeviation && drawingActive) {
            const devPulse = 0.5 + 0.5 * Math.sin(ambientTime * 18);
            ctx.strokeStyle = `rgba(240, 82, 108, ${(0.55 + devPulse * 0.4).toFixed(3)})`;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, ringRadius + 8, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Luminous tracing halo
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
        glow.addColorStop(
            0,
            drawingActive ? 'rgba(123, 224, 160, 0.45)' : 'rgba(111, 164, 216, 0.30)'
        );
        glow.addColorStop(1, 'rgba(111, 164, 216, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();

        // Precision outer reticle
        ctx.strokeStyle = drawingActive ? '#7be0a0' : PALETTE.bluedSteelHighlight;
        ctx.lineWidth = drawingActive ? 2.1 : 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Crosshair ticks
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * (ringRadius - 4), Math.sin(a) * (ringRadius - 4));
            ctx.lineTo(Math.cos(a) * (ringRadius + 4), Math.sin(a) * (ringRadius + 4));
            ctx.stroke();
        }

        // Brass collar + tracing tip
        ctx.fillStyle = PALETTE.brassBright;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = drawingActive ? '#7be0a0' : PALETTE.rubyGlow;
        ctx.beginPath();
        ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();

        const modeLabel = excessiveDeviation && drawingActive
            ? 'OFF-PATH'
            : drawingActive
                ? 'TRACING'
                : 'STANDBY';
        this._drawCanvasTag(ctx, 0, 29, `OUTPUT (${scale.toFixed(2)}× · ${modeLabel})`);
        ctx.restore();
    }

    /**
     * Displays a brief celebratory banner when advancing between Master Coilworks Finale sections.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ title: string, remaining: number, duration: number }} notice
     */
    _drawSectionNotice(ctx, notice) {
        const alpha = Math.min(1, notice.remaining / Math.max(0.1, notice.duration * 0.45));
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        const y = 136;
        const w = 430;
        const h = 34;
        const x = this.logicalWidth * 0.5 - w * 0.5;

        ctx.fillStyle = 'rgba(18, 12, 7, 0.92)';
        ctx.strokeStyle = 'rgba(248, 223, 156, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 13px Cinzel, serif';
        ctx.fillStyle = '#ffe59f';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(notice.title, this.logicalWidth * 0.5, y + h * 0.5 + 0.5);
        ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x
     * @param {number} y
     * @param {string} label
     */
    _drawCanvasTag(ctx, x, y, label) {
        ctx.save();
        ctx.font = '600 10px Consolas, ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const paddingX = 6;
        const textWidth = ctx.measureText(label).width;
        const boxW = textWidth + paddingX * 2;
        const boxH = 16;

        ctx.fillStyle = 'rgba(14, 9, 5, 0.82)';
        ctx.strokeStyle = 'rgba(229, 190, 107, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x - boxW * 0.5, y - boxH * 0.5, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = PALETTE.ivoryText;
        ctx.fillText(label, x, y + 0.5);
        ctx.restore();
    }
}
