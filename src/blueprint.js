import { BLUEPRINT_CONFIG, PANTOGRAPH_CONFIG } from './config.js';

/**
 * Reusable blueprint pattern library prepared for five future playable levels.
 * Coordinates are defined in normalized miniature unit space [-1, 1] around
 * the miniature blueprint center, supporting lines, polylines, polygons,
 * circles/arcs, and multi-path horological patterns.
 */
export const BLUEPRINT_LIBRARY = Object.freeze([
    {
        id: 'calibration-escapement-crest',
        name: 'Calibration I — Escapement Crest',
        recommendedScale: 2.0,
        requiredAccuracy: 75,
        shapes: [
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.92 },
                    { x: 0.92, y: 0 },
                    { x: 0, y: 0.92 },
                    { x: -0.92, y: 0 },
                ],
            },
            {
                type: 'line',
                from: { x: -0.58, y: 0 },
                to: { x: 0.58, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0, y: -0.58 },
                to: { x: 0, y: 0.58 },
            },
        ],
    },
    {
        id: 'blueprint-chronometer-ring',
        name: 'Pattern II — Chronometer Dial',
        recommendedScale: 2.0,
        requiredAccuracy: 75,
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.86,
                segments: 36,
            },
            {
                type: 'polyline',
                closed: false,
                points: [
                    { x: 0, y: -0.55 },
                    { x: 0, y: 0 },
                    { x: 0.48, y: 0.28 },
                ],
            },
        ],
    },
    {
        id: 'blueprint-mainspring-spiral',
        name: 'Pattern III — Mainspring Coil',
        recommendedScale: 2.0,
        requiredAccuracy: 78,
        shapes: [
            {
                type: 'polyline',
                closed: false,
                points: [
                    { x: -0.82, y: -0.78 },
                    { x: 0.82, y: -0.78 },
                    { x: 0.82, y: 0.78 },
                    { x: -0.62, y: 0.78 },
                    { x: -0.62, y: -0.44 },
                    { x: 0.44, y: -0.44 },
                    { x: 0.44, y: 0.36 },
                    { x: -0.22, y: 0.36 },
                ],
            },
        ],
    },
    {
        id: 'blueprint-tourbillon-star',
        name: 'Pattern IV — Tourbillon Cage',
        recommendedScale: 2.0,
        requiredAccuracy: 78,
        shapes: [
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.95 },
                    { x: 0.82, y: 0.52 },
                    { x: -0.82, y: 0.52 },
                ],
            },
            {
                type: 'polygon',
                points: [
                    { x: 0, y: 0.95 },
                    { x: -0.82, y: -0.52 },
                    { x: 0.82, y: -0.52 },
                ],
            },
        ],
    },
    {
        id: 'blueprint-regulators-bridge',
        name: 'Pattern V — Regulator Bridge',
        recommendedScale: 2.0,
        requiredAccuracy: 80,
        shapes: [
            {
                type: 'arc',
                cx: 0,
                cy: 0.12,
                r: 0.85,
                startAngle: Math.PI * 1.1,
                endAngle: Math.PI * 1.9,
                segments: 24,
            },
            {
                type: 'polyline',
                closed: true,
                points: [
                    { x: -0.85, y: 0.12 },
                    { x: -0.45, y: 0.72 },
                    { x: 0.45, y: 0.72 },
                    { x: 0.85, y: 0.12 },
                    { x: 0.38, y: -0.22 },
                    { x: -0.38, y: -0.22 },
                ],
            },
        ],
    },
]);

/**
 * Converts a normalized shape definition into an array of 2D polyline vertices.
 * @param {object} shape
 * @param {{ x: number, y: number }} center
 * @param {number} radius
 * @returns {{ points: Array<{ x: number, y: number }>, closed: boolean }}
 */
function materializeShape(shape, center, radius) {
    const toPoint = (nx, ny) => ({
        x: center.x + nx * radius,
        y: center.y + ny * radius,
    });

    if (shape.type === 'line') {
        return {
            points: [
                toPoint(shape.from.x, shape.from.y),
                toPoint(shape.to.x, shape.to.y),
            ],
            closed: false,
        };
    }

    if (shape.type === 'polygon') {
        const pts = shape.points.map((p) => toPoint(p.x, p.y));
        if (pts.length > 0) {
            pts.push({ ...pts[0] });
        }
        return { points: pts, closed: true };
    }

    if (shape.type === 'polyline') {
        const pts = shape.points.map((p) => toPoint(p.x, p.y));
        if (shape.closed && pts.length > 0) {
            pts.push({ ...pts[0] });
        }
        return { points: pts, closed: Boolean(shape.closed) };
    }

    if (shape.type === 'circle') {
        const segments = Math.max(12, shape.segments ?? 32);
        const pts = [];
        for (let i = 0; i <= segments; i++) {
            const a = (i / segments) * Math.PI * 2;
            pts.push(
                toPoint(
                    (shape.cx ?? 0) + Math.cos(a) * shape.r,
                    (shape.cy ?? 0) + Math.sin(a) * shape.r
                )
            );
        }
        return { points: pts, closed: true };
    }

    if (shape.type === 'arc') {
        const segments = Math.max(8, shape.segments ?? 20);
        const pts = [];
        const start = shape.startAngle ?? 0;
        const end = shape.endAngle ?? Math.PI;
        for (let i = 0; i <= segments; i++) {
            const t = i / segments;
            const a = start + (end - start) * t;
            pts.push(
                toPoint(
                    (shape.cx ?? 0) + Math.cos(a) * shape.r,
                    (shape.cy ?? 0) + Math.sin(a) * shape.r
                )
            );
        }
        return { points: pts, closed: false };
    }

    return { points: [], closed: false };
}

/**
 * Samples evenly-spaced reference points along materialized polylines
 * for consistent distance-based accuracy evaluation.
 * @param {Array<{ points: Array<{ x: number, y: number }> }>} polylines
 * @param {number} spacing
 * @returns {Array<{ x: number, y: number, pathIndex: number, covered: boolean }>}
 */
function samplePolylines(polylines, spacing) {
    const samples = [];

    polylines.forEach((poly, pathIndex) => {
        const pts = poly.points;
        if (pts.length < 2) {
            return;
        }

        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            const segLen = Math.hypot(b.x - a.x, b.y - a.y);
            if (segLen < 1e-4) {
                continue;
            }
            const steps = Math.max(1, Math.ceil(segLen / spacing));
            const startStep = i === 1 ? 0 : 1;
            for (let s = startStep; s <= steps; s++) {
                const t = s / steps;
                samples.push({
                    x: a.x + (b.x - a.x) * t,
                    y: a.y + (b.y - a.y) * t,
                    pathIndex,
                    covered: false,
                });
            }
        }
    });

    return samples;
}

/**
 * Builds a complete miniature + target blueprint instance aligned with the
 * pantograph anchor so tracing over the miniature projects onto the target area.
 *
 * @param {string | number} [idOrIndex=0]
 * @param {{
 *   anchor?: { x: number, y: number },
 *   miniCenter?: { x: number, y: number },
 *   miniRadius?: number,
 * }} [placement]
 */
export function createBlueprintInstance(idOrIndex = 0, placement = {}) {
    let template = BLUEPRINT_LIBRARY[0];
    if (typeof idOrIndex === 'number') {
        template = BLUEPRINT_LIBRARY[idOrIndex] ?? BLUEPRINT_LIBRARY[0];
    } else if (typeof idOrIndex === 'string') {
        template = BLUEPRINT_LIBRARY.find((bp) => bp.id === idOrIndex) ?? BLUEPRINT_LIBRARY[0];
    }

    const anchor = placement.anchor ?? PANTOGRAPH_CONFIG.anchor;
    const miniCenter = placement.miniCenter ?? BLUEPRINT_CONFIG.miniCenter;
    const miniRadius = placement.miniRadius ?? BLUEPRINT_CONFIG.miniRadius;
    const targetScale = template.recommendedScale ?? BLUEPRINT_CONFIG.defaultTargetScale;

    const targetCenter = {
        x: anchor.x + (miniCenter.x - anchor.x) * targetScale,
        y: anchor.y + (miniCenter.y - anchor.y) * targetScale,
    };
    const targetRadius = miniRadius * targetScale;

    const miniPolylines = template.shapes.map((shape) =>
        materializeShape(shape, miniCenter, miniRadius)
    );
    const targetPolylines = template.shapes.map((shape) =>
        materializeShape(shape, targetCenter, targetRadius)
    );

    const targetSamples = samplePolylines(
        targetPolylines,
        BLUEPRINT_CONFIG.sampleSpacingPx
    );

    const targetSegments = [];
    for (const poly of targetPolylines) {
        for (let i = 1; i < poly.points.length; i++) {
            targetSegments.push({
                a: poly.points[i - 1],
                b: poly.points[i],
            });
        }
    }

    return {
        id: template.id,
        name: template.name,
        recommendedScale: targetScale,
        requiredAccuracy: template.requiredAccuracy,
        miniCenter,
        miniRadius,
        targetCenter,
        targetRadius,
        miniPolylines,
        targetPolylines,
        targetSegments,
        targetSamples,
    };
}
