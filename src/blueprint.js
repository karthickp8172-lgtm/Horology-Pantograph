import { BLUEPRINT_CONFIG, PANTOGRAPH_CONFIG } from './config.js';

/**
 * Generates a normalized 2D gear silhouette polygon centered at (cx, cy).
 * @param {number} cx
 * @param {number} cy
 * @param {number} outerR
 * @param {number} innerR
 * @param {number} teeth
 * @returns {Array<{ x: number, y: number }>}
 */
function buildGearPolygon(cx, cy, outerR, innerR, teeth) {
    const pts = [];
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
        const base = i * step;
        const a0 = base;
        const a1 = base + step * 0.22;
        const a2 = base + step * 0.48;
        const a3 = base + step * 0.7;
        pts.push({ x: cx + Math.cos(a0) * innerR, y: cy + Math.sin(a0) * innerR });
        pts.push({ x: cx + Math.cos(a1) * outerR, y: cy + Math.sin(a1) * outerR });
        pts.push({ x: cx + Math.cos(a2) * outerR, y: cy + Math.sin(a2) * outerR });
        pts.push({ x: cx + Math.cos(a3) * innerR, y: cy + Math.sin(a3) * innerR });
    }
    return pts;
}

/**
 * Five progressive Level 1 blueprint challenges increasing in geometric
 * complexity, path length, sample count, and required precision.
 */
export const BLUEPRINT_LIBRARY = Object.freeze([
    {
        id: 'level-1-ch-1',
        challengeNumber: 1,
        title: 'The Simple Gear',
        name: 'Level 1 · Ch. 1 — The Simple Gear',
        difficulty: 'Easy',
        description: 'Basic circular and straight-line tracing.',
        recommendedScale: 2.0,
        requiredAccuracy: 80,
        toleranceRadius: 20,
        parTimeSeconds: 35,
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.78,
                segments: 28,
            },
            {
                type: 'line',
                from: { x: -0.78, y: 0 },
                to: { x: 0.78, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0, y: -0.78 },
                to: { x: 0, y: 0.78 },
            },
        ],
    },
    {
        id: 'level-1-ch-2',
        challengeNumber: 2,
        title: 'The Clock Hand',
        name: 'Level 1 · Ch. 2 — The Clock Hand',
        difficulty: 'Easy-Med',
        description: 'Angled lines and precise endpoints.',
        recommendedScale: 2.0,
        requiredAccuracy: 82,
        toleranceRadius: 19,
        parTimeSeconds: 40,
        shapes: [
            {
                type: 'polyline',
                closed: true,
                points: [
                    { x: 0, y: 0.34 },
                    { x: -0.2, y: 0.04 },
                    { x: -0.08, y: -0.56 },
                    { x: 0, y: -0.92 },
                    { x: 0.08, y: -0.56 },
                    { x: 0.2, y: 0.04 },
                ],
            },
            {
                type: 'line',
                from: { x: 0, y: 0 },
                to: { x: 0.72, y: -0.44 },
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0.56,
                r: 0.22,
                segments: 18,
            },
        ],
    },
    {
        id: 'level-1-ch-3',
        challengeNumber: 3,
        title: 'The Brass Key',
        name: 'Level 1 · Ch. 3 — The Brass Key',
        difficulty: 'Medium',
        description: 'Connected geometric paths and stepped teeth.',
        recommendedScale: 2.0,
        requiredAccuracy: 84,
        toleranceRadius: 18,
        parTimeSeconds: 45,
        shapes: [
            {
                type: 'circle',
                cx: -0.52,
                cy: -0.06,
                r: 0.34,
                segments: 24,
            },
            {
                type: 'polyline',
                closed: false,
                points: [
                    { x: -0.18, y: -0.06 },
                    { x: 0.86, y: -0.06 },
                    { x: 0.86, y: 0.36 },
                    { x: 0.62, y: 0.36 },
                    { x: 0.62, y: 0.14 },
                    { x: 0.38, y: 0.14 },
                    { x: 0.38, y: 0.36 },
                    { x: 0.14, y: 0.36 },
                    { x: 0.14, y: -0.06 },
                ],
            },
        ],
    },
    {
        id: 'level-1-ch-4',
        challengeNumber: 4,
        title: 'The Twin Cog',
        name: 'Level 1 · Ch. 4 — The Twin Cog',
        difficulty: 'Hard',
        description: 'Two connected gear-like shapes.',
        recommendedScale: 2.0,
        requiredAccuracy: 86,
        toleranceRadius: 17,
        parTimeSeconds: 55,
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(-0.44, -0.22, 0.44, 0.32, 6),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.44, 0.22, 0.44, 0.32, 6),
            },
            {
                type: 'line',
                from: { x: -0.44, y: -0.22 },
                to: { x: 0.44, y: 0.22 },
            },
        ],
    },
    {
        id: 'level-1-ch-5',
        challengeNumber: 5,
        title: 'The First Mechanism',
        name: 'Level 1 · Ch. 5 — The First Mechanism',
        difficulty: 'Master',
        description: 'Complex combined horology blueprint.',
        recommendedScale: 2.0,
        requiredAccuracy: 88,
        toleranceRadius: 16,
        parTimeSeconds: 65,
        shapes: [
            {
                type: 'arc',
                cx: 0,
                cy: 0.04,
                r: 0.88,
                startAngle: Math.PI * 0.82,
                endAngle: Math.PI * 2.18,
                segments: 28,
            },
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.62 },
                    { x: 0.56, y: 0.02 },
                    { x: 0, y: 0.66 },
                    { x: -0.56, y: 0.02 },
                ],
            },
            {
                type: 'polyline',
                closed: false,
                points: [
                    { x: -0.74, y: 0.54 },
                    { x: 0, y: 0.02 },
                    { x: 0.74, y: 0.54 },
                ],
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0.02,
                r: 0.22,
                segments: 18,
            },
        ],
    },
]);

/**
 * Three progressive Level 2 challenges designed for the 3-node pantograph
 * inside The Rising Chamber.
 */
export const LEVEL_2_BLUEPRINTS = Object.freeze([
    {
        id: 'level-2-ch-1',
        levelNumber: 2,
        challengeNumber: 1,
        title: 'The Chamber Dial',
        name: 'Level 2 · Ch. 1 — The Chamber Dial',
        difficulty: 'Normal',
        description: 'Trace a large circular clock pattern with inner index markings.',
        recommendedScale: 2.0,
        requiredAccuracy: 82,
        toleranceRadius: 18,
        parTimeSeconds: 45,
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.9,
                segments: 36,
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.56,
                segments: 28,
            },
            {
                type: 'line',
                from: { x: 0, y: -0.9 },
                to: { x: 0, y: -0.56 },
            },
            {
                type: 'line',
                from: { x: 0.9, y: 0 },
                to: { x: 0.56, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0, y: 0.9 },
                to: { x: 0, y: 0.56 },
            },
            {
                type: 'line',
                from: { x: -0.9, y: 0 },
                to: { x: -0.56, y: 0 },
            },
        ],
    },
    {
        id: 'level-2-ch-2',
        levelNumber: 2,
        challengeNumber: 2,
        title: 'The Floodgate Symbol',
        name: 'Level 2 · Ch. 2 — The Floodgate Symbol',
        difficulty: 'Normal+',
        description: 'Trace a multi-section geometric floodgate blueprint.',
        recommendedScale: 2.0,
        requiredAccuracy: 84,
        toleranceRadius: 17,
        parTimeSeconds: 55,
        shapes: [
            {
                type: 'polygon',
                points: [
                    { x: -0.78, y: -0.74 },
                    { x: 0.78, y: -0.74 },
                    { x: 0.56, y: 0.78 },
                    { x: -0.56, y: 0.78 },
                ],
            },
            {
                type: 'line',
                from: { x: 0, y: -0.74 },
                to: { x: 0, y: 0.78 },
            },
            {
                type: 'polyline',
                closed: false,
                points: [
                    { x: -0.58, y: 0.16 },
                    { x: -0.28, y: -0.1 },
                    { x: 0, y: 0.16 },
                    { x: 0.28, y: -0.1 },
                    { x: 0.58, y: 0.16 },
                ],
            },
        ],
    },
    {
        id: 'level-2-ch-3',
        levelNumber: 2,
        challengeNumber: 3,
        title: 'The Rising Master Gear',
        name: 'Level 2 · Ch. 3 — The Rising Master Gear',
        difficulty: 'Hard',
        description: 'Trace a complex connected mechanical master gear.',
        recommendedScale: 2.0,
        requiredAccuracy: 86,
        toleranceRadius: 16,
        parTimeSeconds: 65,
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.88, 0.66, 8),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.34,
                segments: 24,
            },
            {
                type: 'line',
                from: { x: -0.46, y: -0.46 },
                to: { x: 0.46, y: 0.46 },
            },
            {
                type: 'line',
                from: { x: -0.46, y: 0.46 },
                to: { x: 0.46, y: -0.46 },
            },
        ],
    },
]);

/**
 * Three upgraded precision Level 3 challenges engineered for the 4-node pantograph
 * at 2.50x extension inside The Coilworks Labyrinth.
 */
export const LEVEL_3_BLUEPRINTS = Object.freeze([
    {
        id: 'level-3-ch-1',
        levelNumber: 3,
        challengeNumber: 1,
        title: 'The Gear Bridge',
        name: 'Level 3 · Ch. 1 — The Gear Bridge',
        difficulty: 'Medium-Hard',
        toleranceLevel: 'Calibrated',
        description: 'Trace interconnected multi-sized gears linked by structural bridge struts.',
        recommendedScale: 2.5,
        miniCenter: { x: 445, y: 405 },
        requiredAccuracy: 85,
        toleranceRadius: 16,
        parTimeSeconds: 65,
        maxCorrections: 3,
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(-0.46, 0.08, 0.44, 0.31, 8),
            },
            {
                type: 'circle',
                cx: -0.46,
                cy: 0.08,
                r: 0.14,
                segments: 16,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.46, 0.08, 0.35, 0.24, 7),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0, -0.44, 0.23, 0.15, 6),
            },
            {
                type: 'line',
                from: { x: -0.46, y: -0.44 },
                to: { x: 0.46, y: -0.44 },
            },
            {
                type: 'line',
                from: { x: -0.46, y: 0.52 },
                to: { x: 0.46, y: 0.52 },
            },
        ],
    },
    {
        id: 'level-3-ch-2',
        levelNumber: 3,
        challengeNumber: 2,
        title: 'The Mechanical Compass',
        name: 'Level 3 · Ch. 2 — The Mechanical Compass',
        difficulty: 'Hard',
        toleranceLevel: 'Strict',
        description: 'Trace symmetrical compass arcs, calibrated dial rings, and precise angular tips.',
        recommendedScale: 2.5,
        miniCenter: { x: 445, y: 405 },
        requiredAccuracy: 85,
        toleranceRadius: 15,
        parTimeSeconds: 70,
        maxCorrections: 3,
        shapes: [
            {
                type: 'arc',
                cx: 0,
                cy: 0,
                r: 0.88,
                startAngle: -Math.PI * 0.86,
                endAngle: -Math.PI * 0.14,
                segments: 24,
            },
            {
                type: 'arc',
                cx: 0,
                cy: 0,
                r: 0.88,
                startAngle: Math.PI * 0.14,
                endAngle: Math.PI * 0.86,
                segments: 24,
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.48,
                segments: 28,
            },
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.92 },
                    { x: 0.17, y: -0.22 },
                    { x: 0.54, y: -0.54 },
                    { x: 0.22, y: -0.17 },
                    { x: 0.9, y: 0 },
                    { x: 0.22, y: 0.17 },
                    { x: 0.54, y: 0.54 },
                    { x: 0.17, y: 0.22 },
                    { x: 0, y: 0.92 },
                    { x: -0.17, y: 0.22 },
                    { x: -0.54, y: 0.54 },
                    { x: -0.22, y: 0.17 },
                    { x: -0.9, y: 0 },
                    { x: -0.22, y: -0.17 },
                    { x: -0.54, y: -0.54 },
                    { x: -0.17, y: -0.22 },
                ],
            },
            {
                type: 'line',
                from: { x: -0.88, y: 0 },
                to: { x: -0.48, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0.48, y: 0 },
                to: { x: 0.88, y: 0 },
            },
        ],
    },
    {
        id: 'level-3-ch-3',
        levelNumber: 3,
        challengeNumber: 3,
        title: 'The Coilworks Emblem',
        name: 'Level 3 · Ch. 3 — The Coilworks Emblem',
        difficulty: 'Expert',
        toleranceLevel: 'Masterwork',
        description: 'Trace interlocking hexagonal armor, escapement teeth, core jewel, and diagonal braces.',
        recommendedScale: 2.5,
        miniCenter: { x: 445, y: 405 },
        requiredAccuracy: 85,
        toleranceRadius: 14,
        parTimeSeconds: 80,
        maxCorrections: 3,
        shapes: [
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.9 },
                    { x: 0.78, y: -0.45 },
                    { x: 0.78, y: 0.45 },
                    { x: 0, y: 0.9 },
                    { x: -0.78, y: 0.45 },
                    { x: -0.78, y: -0.45 },
                ],
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.56, 0.41, 10),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.2,
                segments: 18,
            },
            {
                type: 'line',
                from: { x: -0.78, y: -0.45 },
                to: { x: 0.78, y: 0.45 },
            },
            {
                type: 'line',
                from: { x: -0.78, y: 0.45 },
                to: { x: 0.78, y: -0.45 },
            },
            {
                type: 'line',
                from: { x: 0, y: -0.9 },
                to: { x: 0, y: 0.9 },
            },
        ],
    },
    {
        id: 'level-3-ch-4',
        levelNumber: 3,
        challengeNumber: 4,
        isFinale: true,
        title: 'The Master Coilworks Blueprint',
        name: 'Level 3 · Finale — The Master Coilworks Blueprint',
        difficulty: 'Finale',
        toleranceLevel: 'Sovereign',
        description:
            'Boss challenge: complete all three connected blueprint sections sequentially while mastering Coilworks hazards.',
        recommendedScale: 2.5,
        miniCenter: { x: 445, y: 405 },
        requiredAccuracy: 85,
        toleranceRadius: 15,
        parTimeSeconds: 115,
        maxCorrections: 4,
        sections: [
            {
                id: 'finale-sec-1',
                sectionNumber: 1,
                title: 'Section 1: Outer Gear Assembly',
                requiredAccuracy: 85,
                hazardSpeedScale: 0.88,
                shapes: [
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0, 0, 0.94, 0.78, 12),
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.67,
                        segments: 34,
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: -0.94 },
                        to: { x: 0, y: -0.67 },
                    },
                    {
                        type: 'line',
                        from: { x: 0.94, y: 0 },
                        to: { x: 0.67, y: 0 },
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: 0.94 },
                        to: { x: 0, y: 0.67 },
                    },
                    {
                        type: 'line',
                        from: { x: -0.94, y: 0 },
                        to: { x: -0.67, y: 0 },
                    },
                ],
            },
            {
                id: 'finale-sec-2',
                sectionNumber: 2,
                title: 'Section 2: Central Clockwork Pattern',
                requiredAccuracy: 85,
                hazardSpeedScale: 1.05,
                shapes: [
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.56,
                        startAngle: -Math.PI * 0.85,
                        endAngle: -Math.PI * 0.15,
                        segments: 20,
                    },
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.56,
                        startAngle: Math.PI * 0.15,
                        endAngle: Math.PI * 0.85,
                        segments: 20,
                    },
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0, 0, 0.45, 0.34, 8),
                    },
                    {
                        type: 'line',
                        from: { x: -0.67, y: 0 },
                        to: { x: -0.45, y: 0 },
                    },
                    {
                        type: 'line',
                        from: { x: 0.45, y: 0 },
                        to: { x: 0.67, y: 0 },
                    },
                ],
            },
            {
                id: 'finale-sec-3',
                sectionNumber: 3,
                title: 'Section 3: Master Coilworks Emblem',
                requiredAccuracy: 85,
                hazardSpeedScale: 1.24,
                shapes: [
                    {
                        type: 'polygon',
                        points: [
                            { x: 0, y: -0.34 },
                            { x: 0.09, y: -0.09 },
                            { x: 0.34, y: 0 },
                            { x: 0.09, y: 0.09 },
                            { x: 0, y: 0.34 },
                            { x: -0.09, y: 0.09 },
                            { x: -0.34, y: 0 },
                            { x: -0.09, y: -0.09 },
                        ],
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.18,
                        segments: 18,
                    },
                    {
                        type: 'line',
                        from: { x: -0.34, y: 0 },
                        to: { x: 0.34, y: 0 },
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: -0.34 },
                        to: { x: 0, y: 0.34 },
                    },
                ],
            },
        ],
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.94, 0.78, 12),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.67,
                segments: 34,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.45, 0.34, 8),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.18,
                segments: 18,
            },
        ],
    },
]);

/**
 * Three progressive Level 4 challenges engineered for the 5-node planetary pantograph
 * at 2.50x extension inside The Flooded Orrery.
 */
export const LEVEL_4_BLUEPRINTS = Object.freeze([
    {
        id: 'level-4-ch-1',
        levelNumber: 4,
        challengeNumber: 1,
        title: 'Orrery Outer Ring',
        name: 'Level 4 · Ch. 1 — Orrery Outer Ring',
        difficulty: 'Hard',
        toleranceLevel: 'Astronomical',
        description: 'Trace concentric celestial rings, twin orbital gear pinions, and cardinal meridian endpoints.',
        recommendedScale: 2.5,
        miniCenter: { x: 452, y: 402 },
        requiredAccuracy: 85,
        toleranceRadius: 15,
        parTimeSeconds: 70,
        maxCorrections: 4,
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.9,
                segments: 40,
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.62,
                segments: 32,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(-0.62, 0, 0.24, 0.16, 7),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.62, 0, 0.24, 0.16, 7),
            },
            {
                type: 'line',
                from: { x: 0, y: -0.9 },
                to: { x: 0, y: -0.62 },
            },
            {
                type: 'line',
                from: { x: 0, y: 0.62 },
                to: { x: 0, y: 0.9 },
            },
        ],
    },
    {
        id: 'level-4-ch-2',
        levelNumber: 4,
        challengeNumber: 2,
        title: 'Celestial Gear Map',
        name: 'Level 4 · Ch. 2 — Celestial Gear Map',
        difficulty: 'Hard+',
        toleranceLevel: 'Precision',
        description: 'Trace three interconnected planetary gears, calibrated arcs, and tight alignment chords.',
        recommendedScale: 2.5,
        miniCenter: { x: 452, y: 402 },
        requiredAccuracy: 86,
        toleranceRadius: 14,
        parTimeSeconds: 80,
        maxCorrections: 4,
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(-0.16, 0.14, 0.52, 0.38, 10),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.56, -0.44, 0.28, 0.19, 7),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(-0.58, -0.44, 0.22, 0.15, 6),
            },
            {
                type: 'arc',
                cx: -0.16,
                cy: 0.14,
                r: 0.78,
                startAngle: -Math.PI * 0.65,
                endAngle: Math.PI * 0.28,
                segments: 28,
            },
            {
                type: 'line',
                from: { x: -0.16, y: 0.14 },
                to: { x: 0.56, y: -0.44 },
            },
            {
                type: 'line',
                from: { x: -0.58, y: -0.44 },
                to: { x: -0.16, y: 0.14 },
            },
        ],
    },
    {
        id: 'level-4-ch-3',
        levelNumber: 4,
        challengeNumber: 3,
        title: 'Flooded Orrery Symbol',
        name: 'Level 4 · Ch. 3 — Flooded Orrery Symbol',
        difficulty: 'Master',
        toleranceLevel: 'Sovereign',
        description: 'Trace the master astrolabe crest with octagonal bezel, tide arcs, escapement crown, star, and vernier ticks.',
        recommendedScale: 2.5,
        miniCenter: { x: 452, y: 402 },
        requiredAccuracy: 88,
        toleranceRadius: 13,
        parTimeSeconds: 95,
        maxCorrections: 3,
        shapes: [
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.92 },
                    { x: 0.65, y: -0.65 },
                    { x: 0.92, y: 0 },
                    { x: 0.65, y: 0.65 },
                    { x: 0, y: 0.92 },
                    { x: -0.65, y: 0.65 },
                    { x: -0.92, y: 0 },
                    { x: -0.65, y: -0.65 },
                ],
            },
            {
                type: 'arc',
                cx: 0,
                cy: 0,
                r: 0.68,
                startAngle: -Math.PI * 0.85,
                endAngle: -Math.PI * 0.15,
                segments: 24,
            },
            {
                type: 'arc',
                cx: 0,
                cy: 0,
                r: 0.68,
                startAngle: Math.PI * 0.15,
                endAngle: Math.PI * 0.85,
                segments: 24,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.5, 0.36, 8),
            },
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.44 },
                    { x: 0.11, y: -0.14 },
                    { x: 0.36, y: -0.36 },
                    { x: 0.14, y: -0.11 },
                    { x: 0.44, y: 0 },
                    { x: 0.14, y: 0.11 },
                    { x: 0.36, y: 0.36 },
                    { x: 0.11, y: 0.14 },
                    { x: 0, y: 0.44 },
                    { x: -0.11, y: 0.14 },
                    { x: -0.36, y: 0.36 },
                    { x: -0.14, y: 0.11 },
                    { x: -0.44, y: 0 },
                    { x: -0.14, y: -0.11 },
                    { x: -0.36, y: -0.36 },
                    { x: -0.11, y: -0.14 },
                ],
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.15,
                segments: 16,
            },
            {
                type: 'line',
                from: { x: -0.92, y: 0 },
                to: { x: -0.68, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0.68, y: 0 },
                to: { x: 0.92, y: 0 },
            },
        ],
    },
    {
        id: 'level-4-ch-4',
        levelNumber: 4,
        challengeNumber: 4,
        isFinale: true,
        title: 'The Drowned Celestial Masterpiece',
        name: 'Level 4 · Finale — The Drowned Celestial Masterpiece',
        difficulty: 'Finale',
        toleranceLevel: 'Celestial',
        description:
            'Level 4 Finale: master all three connected astronomical blueprint stages amid surging floodwaters and clockwork hazards.',
        recommendedScale: 2.5,
        miniCenter: { x: 452, y: 402 },
        requiredAccuracy: 85,
        toleranceRadius: 14,
        parTimeSeconds: 125,
        maxCorrections: 5,
        sections: [
            {
                id: 'orrery-finale-sec-1',
                sectionNumber: 1,
                title: 'Stage 1: Celestial Outer Ring',
                requiredAccuracy: 85,
                hazardSpeedScale: 0.88,
                waterSpeedScale: 1.0,
                shapes: [
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.94,
                        segments: 42,
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.72,
                        segments: 34,
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: -0.94 },
                        to: { x: 0, y: -0.72 },
                    },
                    {
                        type: 'line',
                        from: { x: 0.94, y: 0 },
                        to: { x: 0.72, y: 0 },
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: 0.94 },
                        to: { x: 0, y: 0.72 },
                    },
                    {
                        type: 'line',
                        from: { x: -0.94, y: 0 },
                        to: { x: -0.72, y: 0 },
                    },
                ],
            },
            {
                id: 'orrery-finale-sec-2',
                sectionNumber: 2,
                title: 'Stage 2: The Flooded Gear Network',
                requiredAccuracy: 85,
                hazardSpeedScale: 1.08,
                waterSpeedScale: 1.12,
                shapes: [
                    {
                        type: 'polygon',
                        points: buildGearPolygon(-0.35, 0, 0.34, 0.24, 8),
                    },
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0.35, 0, 0.34, 0.24, 8),
                    },
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.58,
                        startAngle: -Math.PI * 0.78,
                        endAngle: -Math.PI * 0.22,
                        segments: 20,
                    },
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.58,
                        startAngle: Math.PI * 0.22,
                        endAngle: Math.PI * 0.78,
                        segments: 20,
                    },
                    {
                        type: 'line',
                        from: { x: -0.72, y: 0 },
                        to: { x: 0.72, y: 0 },
                    },
                ],
            },
            {
                id: 'orrery-finale-sec-3',
                sectionNumber: 3,
                title: 'Stage 3: The Grand Orrery Emblem',
                requiredAccuracy: 85,
                hazardSpeedScale: 1.26,
                waterSpeedScale: 1.24,
                shapes: [
                    {
                        type: 'polygon',
                        points: [
                            { x: 0, y: -0.44 },
                            { x: 0.1, y: -0.14 },
                            { x: 0.34, y: -0.34 },
                            { x: 0.14, y: -0.1 },
                            { x: 0.44, y: 0 },
                            { x: 0.14, y: 0.1 },
                            { x: 0.34, y: 0.34 },
                            { x: 0.1, y: 0.14 },
                            { x: 0, y: 0.44 },
                            { x: -0.1, y: 0.14 },
                            { x: -0.34, y: 0.34 },
                            { x: -0.14, y: 0.1 },
                            { x: -0.44, y: 0 },
                            { x: -0.14, y: -0.1 },
                            { x: -0.34, y: -0.34 },
                            { x: -0.1, y: -0.14 },
                        ],
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.18,
                        segments: 18,
                    },
                    {
                        type: 'line',
                        from: { x: -0.48, y: -0.48 },
                        to: { x: 0.48, y: 0.48 },
                    },
                    {
                        type: 'line',
                        from: { x: -0.48, y: 0.48 },
                        to: { x: 0.48, y: -0.48 },
                    },
                ],
            },
        ],
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.94,
                segments: 42,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(-0.35, 0, 0.34, 0.24, 8),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.35, 0, 0.34, 0.24, 8),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.18,
                segments: 18,
            },
        ],
    },
]);

/**
 * Three introductory Level 5 challenges engineered for the 6-node master pantograph
 * at 2.50x extension inside The Grand Horology.
 */
export const LEVEL_5_BLUEPRINTS = Object.freeze([
    {
        id: 'level-5-ch-1',
        levelNumber: 5,
        challengeNumber: 1,
        title: 'Master Gear Foundation',
        name: 'Level 5 · Ch. 1 — Master Gear Foundation',
        difficulty: 'Hard+',
        toleranceLevel: 'Cathedral',
        description: 'Trace the foundational 12-tooth grand cathedral wheel and core structural spokes.',
        recommendedScale: 2.5,
        miniCenter: { x: 460, y: 400 },
        requiredAccuracy: 85,
        toleranceRadius: 16,
        parTimeSeconds: 70,
        maxCorrections: 4,
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.92, 0.76, 12),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.56,
                segments: 32,
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.22,
                segments: 18,
            },
            {
                type: 'line',
                from: { x: 0, y: -0.76 },
                to: { x: 0, y: -0.22 },
            },
            {
                type: 'line',
                from: { x: 0.76, y: 0 },
                to: { x: 0.22, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0, y: 0.76 },
                to: { x: 0, y: 0.22 },
            },
            {
                type: 'line',
                from: { x: -0.76, y: 0 },
                to: { x: -0.22, y: 0 },
            },
        ],
    },
    {
        id: 'level-5-ch-2',
        levelNumber: 5,
        challengeNumber: 2,
        title: 'The Mechanical Universe',
        name: 'Level 5 · Ch. 2 — The Mechanical Universe',
        difficulty: 'Master',
        toleranceLevel: 'Precision',
        description: 'Trace interconnected planetary gears, eccentric cosmic orbits, and meridian arcs.',
        recommendedScale: 2.5,
        miniCenter: { x: 460, y: 400 },
        requiredAccuracy: 86,
        toleranceRadius: 15,
        parTimeSeconds: 80,
        maxCorrections: 4,
        shapes: [
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.9,
                segments: 38,
            },
            {
                type: 'circle',
                cx: -0.2,
                cy: 0.14,
                r: 0.5,
                segments: 26,
            },
            {
                type: 'polygon',
                points: buildGearPolygon(-0.2, 0.14, 0.28, 0.19, 7),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.54, -0.44, 0.26, 0.17, 7),
            },
            {
                type: 'arc',
                cx: 0,
                cy: 0,
                r: 0.68,
                startAngle: -Math.PI * 0.2,
                endAngle: Math.PI * 0.65,
                segments: 24,
            },
            {
                type: 'line',
                from: { x: -0.2, y: 0.14 },
                to: { x: 0.54, y: -0.44 },
            },
        ],
    },
    {
        id: 'level-5-ch-3',
        levelNumber: 5,
        challengeNumber: 3,
        title: 'Grand Horology Seal',
        name: 'Level 5 · Ch. 3 — Grand Horology Seal',
        difficulty: 'Master',
        toleranceLevel: 'Sovereign',
        description: 'Trace the sovereign twelve-sided horological seal, escapement cog, and eight-point chronometer star.',
        recommendedScale: 2.5,
        miniCenter: { x: 460, y: 400 },
        requiredAccuracy: 88,
        toleranceRadius: 14,
        parTimeSeconds: 90,
        maxCorrections: 4,
        shapes: [
            {
                type: 'polygon',
                points: Array.from({ length: 12 }, (_, idx) => {
                    const a = (idx / 12) * Math.PI * 2 - Math.PI * 0.5;
                    return { x: Math.cos(a) * 0.92, y: Math.sin(a) * 0.92 };
                }),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.64, 0.48, 10),
            },
            {
                type: 'polygon',
                points: [
                    { x: 0, y: -0.46 },
                    { x: 0.11, y: -0.15 },
                    { x: 0.36, y: -0.36 },
                    { x: 0.15, y: -0.11 },
                    { x: 0.46, y: 0 },
                    { x: 0.15, y: 0.11 },
                    { x: 0.36, y: 0.36 },
                    { x: 0.11, y: 0.15 },
                    { x: 0, y: 0.46 },
                    { x: -0.11, y: 0.15 },
                    { x: -0.36, y: 0.36 },
                    { x: -0.15, y: 0.11 },
                    { x: -0.46, y: 0 },
                    { x: -0.15, y: -0.11 },
                    { x: -0.36, y: -0.36 },
                    { x: -0.11, y: -0.15 },
                ],
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.16,
                segments: 16,
            },
            {
                type: 'line',
                from: { x: -0.92, y: 0 },
                to: { x: -0.64, y: 0 },
            },
            {
                type: 'line',
                from: { x: 0.64, y: 0 },
                to: { x: 0.92, y: 0 },
            },
        ],
    },
    {
        id: 'level-5-ch-4',
        levelNumber: 5,
        challengeNumber: 4,
        isFinale: true,
        title: 'The Grand Horology – Master of Time',
        name: 'Level 5 · Finale — The Grand Horology – Master of Time',
        difficulty: 'Finale',
        toleranceLevel: 'Imperial',
        description:
            'Final Mission: calibrate all three connected cathedral stages with the six-node mechanism and conquer The Grand Horology.',
        recommendedScale: 2.5,
        miniCenter: { x: 460, y: 400 },
        requiredAccuracy: 85,
        toleranceRadius: 14,
        parTimeSeconds: 150,
        maxCorrections: 6,
        sections: [
            {
                id: 'grand-finale-sec-1',
                sectionNumber: 1,
                title: 'Stage 1: The Eternal Gear',
                requiredAccuracy: 85,
                hazardSpeedScale: 0.85,
                waterSpeedScale: 0.0,
                shapes: [
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0, 0, 0.94, 0.78, 14),
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.64,
                        segments: 38,
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: -0.78 },
                        to: { x: 0, y: -0.56 },
                    },
                    {
                        type: 'line',
                        from: { x: 0.78, y: 0 },
                        to: { x: 0.56, y: 0 },
                    },
                    {
                        type: 'line',
                        from: { x: 0, y: 0.78 },
                        to: { x: 0, y: 0.56 },
                    },
                    {
                        type: 'line',
                        from: { x: -0.78, y: 0 },
                        to: { x: -0.56, y: 0 },
                    },
                ],
            },
            {
                id: 'grand-finale-sec-2',
                sectionNumber: 2,
                title: 'Stage 2: The Drowning Clock',
                requiredAccuracy: 90,
                hazardSpeedScale: 1.04,
                waterSpeedScale: 1.15,
                shapes: [
                    {
                        type: 'polygon',
                        points: buildGearPolygon(-0.34, 0, 0.32, 0.22, 8),
                    },
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0.34, 0, 0.32, 0.22, 8),
                    },
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.56,
                        startAngle: -Math.PI * 0.78,
                        endAngle: -Math.PI * 0.22,
                        segments: 22,
                    },
                    {
                        type: 'arc',
                        cx: 0,
                        cy: 0,
                        r: 0.56,
                        startAngle: Math.PI * 0.22,
                        endAngle: Math.PI * 0.78,
                        segments: 22,
                    },
                    {
                        type: 'line',
                        from: { x: -0.64, y: 0 },
                        to: { x: 0.64, y: 0 },
                    },
                ],
            },
            {
                id: 'grand-finale-sec-3',
                sectionNumber: 3,
                title: 'Stage 3: The Master of Time',
                requiredAccuracy: 88,
                hazardSpeedScale: 1.12,
                waterSpeedScale: 1.24,
                shapes: [
                    {
                        type: 'polygon',
                        points: Array.from({ length: 8 }, (_, idx) => {
                            const a = (idx / 8) * Math.PI * 2 - Math.PI * 0.5;
                            return { x: Math.cos(a) * 0.52, y: Math.sin(a) * 0.52 };
                        }),
                    },
                    {
                        type: 'polygon',
                        points: buildGearPolygon(0, 0, 0.42, 0.31, 12),
                    },
                    {
                        type: 'polygon',
                        points: [
                            { x: 0, y: -0.44 },
                            { x: 0.1, y: -0.14 },
                            { x: 0.34, y: -0.34 },
                            { x: 0.14, y: -0.1 },
                            { x: 0.44, y: 0 },
                            { x: 0.14, y: 0.1 },
                            { x: 0.34, y: 0.34 },
                            { x: 0.1, y: 0.14 },
                            { x: 0, y: 0.44 },
                            { x: -0.1, y: 0.14 },
                            { x: -0.34, y: 0.34 },
                            { x: -0.14, y: 0.1 },
                            { x: -0.44, y: 0 },
                            { x: -0.14, y: -0.1 },
                            { x: -0.34, y: -0.34 },
                            { x: -0.1, y: -0.14 },
                        ],
                    },
                    {
                        type: 'circle',
                        cx: 0,
                        cy: 0,
                        r: 0.14,
                        segments: 18,
                    },
                    {
                        type: 'line',
                        from: { x: -0.48, y: -0.48 },
                        to: { x: 0.48, y: 0.48 },
                    },
                    {
                        type: 'line',
                        from: { x: -0.48, y: 0.48 },
                        to: { x: 0.48, y: -0.48 },
                    },
                ],
            },
        ],
        shapes: [
            {
                type: 'polygon',
                points: buildGearPolygon(0, 0, 0.94, 0.78, 14),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(-0.34, 0, 0.32, 0.22, 8),
            },
            {
                type: 'polygon',
                points: buildGearPolygon(0.34, 0, 0.32, 0.22, 8),
            },
            {
                type: 'circle',
                cx: 0,
                cy: 0,
                r: 0.14,
                segments: 16,
            },
        ],
    },
]);

export const LEVEL_BLUEPRINTS = Object.freeze({
    1: BLUEPRINT_LIBRARY,
    2: LEVEL_2_BLUEPRINTS,
    3: LEVEL_3_BLUEPRINTS,
    4: LEVEL_4_BLUEPRINTS,
    5: LEVEL_5_BLUEPRINTS,
});

/**
 * Returns the blueprint challenge list for the given level number.
 * @param {number} [levelNumber=1]
 */
export function getBlueprintsForLevel(levelNumber = 1) {
    return LEVEL_BLUEPRINTS[levelNumber] ?? BLUEPRINT_LIBRARY;
}

/**
 * Converts a normalized shape definition into an array of 2D polyline vertices.
 * @param {object} shape
 * @param {{ x: number, y: number }} center
 * @param {number} radius
 * @returns {{ points: Array<{ x: number, y: number }>, closed: boolean }}
 */
export function materializeShape(shape, center, radius) {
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
 * Builds an SVG path string for a miniature blueprint preview card.
 * @param {typeof BLUEPRINT_LIBRARY[number]} template
 * @param {number} [size=52]
 * @returns {string}
 */
export function buildBlueprintPreviewPath(template, size = 52) {
    const center = { x: size * 0.5, y: size * 0.5 };
    const radius = size * 0.38;
    const parts = [];

    for (const shape of template.shapes) {
        const { points } = materializeShape(shape, center, radius);
        if (points.length < 2) {
            continue;
        }
        parts.push(`M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`);
        for (let i = 1; i < points.length; i++) {
            parts.push(`L${points[i].x.toFixed(1)},${points[i].y.toFixed(1)}`);
        }
    }
    return parts.join(' ');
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

function buildGeometryForShapes(shapes, miniCenter, miniRadius, targetCenter, targetRadius) {
    const miniPolylines = shapes.map((shape) =>
        materializeShape(shape, miniCenter, miniRadius)
    );
    const targetPolylines = shapes.map((shape) =>
        materializeShape(shape, targetCenter, targetRadius)
    );

    const targetSamples = samplePolylines(
        targetPolylines,
        BLUEPRINT_CONFIG.sampleSpacingPx
    );

    const targetSegments = [];
    const targetEndpoints = [];
    for (let pathIndex = 0; pathIndex < targetPolylines.length; pathIndex++) {
        const poly = targetPolylines[pathIndex];
        const pts = poly.points;
        for (let i = 1; i < pts.length; i++) {
            targetSegments.push({
                a: pts[i - 1],
                b: pts[i],
                pathIndex,
            });
        }
        if (pts.length >= 2) {
            if (poly.closed) {
                targetEndpoints.push({ x: pts[0].x, y: pts[0].y, hit: false, minDist: Infinity });
                const midIdx = Math.floor(pts.length / 2);
                targetEndpoints.push({ x: pts[midIdx].x, y: pts[midIdx].y, hit: false, minDist: Infinity });
            } else {
                targetEndpoints.push({ x: pts[0].x, y: pts[0].y, hit: false, minDist: Infinity });
                const last = pts[pts.length - 1];
                targetEndpoints.push({ x: last.x, y: last.y, hit: false, minDist: Infinity });
            }
        }
    }

    return {
        miniPolylines,
        targetPolylines,
        targetSegments,
        targetSamples,
        targetEndpoints,
    };
}

/**
 * Builds a complete miniature + target blueprint instance aligned with the
 * pantograph anchor so tracing over the miniature projects onto the target area.
 * Supports single-section blueprints and Phase 12 multi-section Finale blueprints.
 *
 * @param {string | number} [idOrIndex=0]
 * @param {{
 *   levelNumber?: number,
 *   anchor?: { x: number, y: number },
 *   miniCenter?: { x: number, y: number },
 *   miniRadius?: number,
 * }} [placement]
 */
export function createBlueprintInstance(idOrIndex = 0, placement = {}) {
    const levelList = getBlueprintsForLevel(placement.levelNumber ?? 1);
    const allBlueprints = [
        ...BLUEPRINT_LIBRARY,
        ...LEVEL_2_BLUEPRINTS,
        ...LEVEL_3_BLUEPRINTS,
        ...LEVEL_4_BLUEPRINTS,
        ...LEVEL_5_BLUEPRINTS,
    ];

    let template = levelList[0];
    if (typeof idOrIndex === 'number') {
        template = levelList[idOrIndex] ?? levelList[0];
    } else if (typeof idOrIndex === 'string') {
        template = allBlueprints.find((bp) => bp.id === idOrIndex) ?? levelList[0];
    }

    const anchor = placement.anchor ?? PANTOGRAPH_CONFIG.anchor;
    const miniCenter = placement.miniCenter ?? template.miniCenter ?? BLUEPRINT_CONFIG.miniCenter;
    const miniRadius = placement.miniRadius ?? BLUEPRINT_CONFIG.miniRadius;
    const targetScale = template.recommendedScale ?? BLUEPRINT_CONFIG.defaultTargetScale;

    const targetCenter = {
        x: anchor.x + (miniCenter.x - anchor.x) * targetScale,
        y: anchor.y + (miniCenter.y - anchor.y) * targetScale,
    };
    const targetRadius = miniRadius * targetScale;

    const toleranceRadius = template.toleranceRadius ?? BLUEPRINT_CONFIG.toleranceRadiusPx;
    const maxToleranceRadius = Math.round(
        toleranceRadius * (BLUEPRINT_CONFIG.excessiveDeviationMultiplier ?? 1.85)
    );

    const rawSections =
        Array.isArray(template.sections) && template.sections.length > 0
            ? template.sections
            : null;

    const sections = rawSections
        ? rawSections.map((sec, idx) => ({
              id: sec.id ?? `${template.id}-sec-${idx + 1}`,
              sectionNumber: sec.sectionNumber ?? idx + 1,
              title: sec.title ?? `Section ${idx + 1}`,
              requiredAccuracy: sec.requiredAccuracy ?? template.requiredAccuracy,
              hazardSpeedScale: sec.hazardSpeedScale ?? 1.0,
              waterSpeedScale: sec.waterSpeedScale ?? 1.0,
              ...buildGeometryForShapes(
                  sec.shapes,
                  miniCenter,
                  miniRadius,
                  targetCenter,
                  targetRadius
              ),
          }))
        : null;

    const activeGeometry = sections
        ? sections[0]
        : buildGeometryForShapes(
              template.shapes,
              miniCenter,
              miniRadius,
              targetCenter,
              targetRadius
          );

    return {
        id: template.id,
        challengeNumber: template.challengeNumber ?? 1,
        isFinale: Boolean(template.isFinale),
        title: template.title ?? template.name,
        name: template.name,
        difficulty: template.difficulty ?? 'Easy',
        toleranceLevel: template.toleranceLevel ?? 'Standard',
        description: template.description ?? '',
        recommendedScale: targetScale,
        requiredAccuracy: template.requiredAccuracy,
        toleranceRadius,
        maxToleranceRadius: Math.max(toleranceRadius + 12, maxToleranceRadius),
        parTimeSeconds: template.parTimeSeconds ?? 45,
        maxCorrections: template.maxCorrections ?? BLUEPRINT_CONFIG.defaultMaxCorrections ?? 3,
        miniCenter,
        miniRadius,
        targetCenter,
        targetRadius,
        sections,
        activeSectionIndex: 0,
        miniPolylines: activeGeometry.miniPolylines,
        targetPolylines: activeGeometry.targetPolylines,
        targetSegments: activeGeometry.targetSegments,
        targetSamples: activeGeometry.targetSamples,
        targetEndpoints: activeGeometry.targetEndpoints,
    };
}
