/**
 * Central configuration and visual constants for Horology Pantograph.
 * Preserves Phase 01 logical canvas geometry and adds Phase 02 menu,
 * clock-hand, and persisted settings definitions.
 */

export const GAME_CONFIG = Object.freeze({
    title: 'Horology Pantograph',
    subtitle: 'The Art of Mechanical Precision',
    logicalWidth: 1280,
    logicalHeight: 720,
    maxDeltaSeconds: 0.05,
    maxDevicePixelRatio: 2,
    loadingDurationSeconds: 0.45,
    initialLevelName: 'Caliber I — Escapement Chamber',
    initialScore: 0,
    initialProgress: 0,
    totalObjectives: 0,
});

export const SETTINGS_CONFIG = Object.freeze({
    storageKey: 'horology_pantograph_settings_v1',
    defaults: Object.freeze({
        musicVolume: 70,
        sfxVolume: 80,
        fullscreen: false,
    }),
});

export const MENU_CONFIG = Object.freeze({
    title: 'HOROLOGY PANTOGRAPH',
    subtitle: 'THE ART OF MECHANICAL PRECISION',
    howToPlaySteps: Object.freeze([
        'Control mechanical linkages.',
        'Scale miniature blueprints.',
        'Trace patterns onto giant walls.',
        'Avoid dangerous mechanical obstacles.',
        'Complete puzzles before environmental hazards become dangerous.',
    ]),
    levelPlaceholders: Object.freeze([
        {
            id: 'caliber-1',
            name: 'Caliber I — Escapement Chamber',
            badge: 'Playable Entry',
            description: 'Enter the brass pocketwatch foundation chamber.',
            unlocked: true,
        },
        {
            id: 'caliber-2',
            name: 'Caliber II — Mainspring Vault',
            badge: 'Coming Later',
            description: 'Pantograph linkage puzzles arrive in upcoming phases.',
            unlocked: false,
        },
        {
            id: 'caliber-3',
            name: 'Caliber III — Tourbillon Gallery',
            badge: 'Coming Later',
            description: 'High-precision blueprint scaling arrives in upcoming phases.',
            unlocked: false,
        },
    ]),
    credits: Object.freeze({
        title: 'Horology Pantograph',
        description:
            'A 2D mechanical physics puzzle set inside an antique brass pocketwatch, where precision linkages scale miniature blueprints onto monumental chamber walls.',
        technology: 'Built with HTML5, CSS3, Vanilla JavaScript, and HTML5 Canvas.',
    }),
});

export const PALETTE = Object.freeze({
    bgOuter: '#0b0705',
    bgMid: '#18100a',
    bgBronze: '#26190f',
    plateDark: '#17100a',
    plateMid: '#2d1e13',
    plateLight: '#46301d',
    brassShadow: '#5a3d1a',
    brassBase: '#9c7233',
    brassMid: '#c49648',
    brassBright: '#e5be6b',
    goldHighlight: '#f8df9c',
    copperAccent: '#8e4d28',
    rubyCore: '#b11d38',
    rubyGlow: '#f0526c',
    bluedSteel: '#2f5a88',
    bluedSteelHighlight: '#6fa4d8',
    ivoryText: '#f2e4c7',
    amberGlow: 'rgba(235, 179, 82, 0.16)',
    vignetteDark: 'rgba(6, 4, 2, 0.78)',
});

export const INPUT_KEYS = Object.freeze({
    UP: 'ArrowUp',
    DOWN: 'ArrowDown',
    LEFT: 'ArrowLeft',
    RIGHT: 'ArrowRight',
    RESTART: 'KeyR',
    PAUSE: 'Escape',
    MUTE: 'KeyM',
});

/**
 * Decorative pocketwatch interior layout in logical 1280x720 coordinates.
 * Positioned below the top HUD and above the footer telemetry bar.
 */
export const WATCH_LAYOUT = Object.freeze({
    centerX: 640,
    centerY: 396,
    caseOuterRadius: 262,
    caseBezelWidth: 22,
    chapterRingOuter: 236,
    chapterRingInner: 214,
    movementRadius: 210,
    clockHands: Object.freeze({
        hourLength: 108,
        minuteLength: 162,
        secondLength: 194,
        secondTail: 36,
        /** Classic 10:10 watchmaker display offset in seconds */
        initialTimeOffsetSeconds: 10 * 3600 + 10 * 60 + 25,
    }),
    gears: Object.freeze([
        {
            id: 'mainspring-barrel',
            x: 492,
            y: 348,
            outerRadius: 82,
            innerRadius: 20,
            teeth: 34,
            toothDepth: 7,
            spokes: 6,
            speed: 0.16,
            tone: 'bronze',
            layer: 0,
        },
        {
            id: 'center-wheel',
            x: 640,
            y: 396,
            outerRadius: 96,
            innerRadius: 24,
            teeth: 40,
            toothDepth: 8,
            spokes: 5,
            speed: -0.12,
            tone: 'brass',
            layer: 1,
        },
        {
            id: 'third-wheel',
            x: 774,
            y: 332,
            outerRadius: 58,
            innerRadius: 15,
            teeth: 24,
            toothDepth: 6,
            spokes: 5,
            speed: 0.25,
            tone: 'gold',
            layer: 1,
        },
        {
            id: 'fourth-wheel',
            x: 766,
            y: 472,
            outerRadius: 64,
            innerRadius: 16,
            teeth: 26,
            toothDepth: 6,
            spokes: 6,
            speed: -0.22,
            tone: 'copper',
            layer: 0,
        },
        {
            id: 'escape-pinion',
            x: 520,
            y: 488,
            outerRadius: 48,
            innerRadius: 12,
            teeth: 18,
            toothDepth: 5,
            spokes: 4,
            speed: 0.36,
            tone: 'gold',
            layer: 1,
        },
        {
            id: 'auxiliary-crown-wheel',
            x: 640,
            y: 254,
            outerRadius: 42,
            innerRadius: 11,
            teeth: 16,
            toothDepth: 5,
            spokes: 4,
            speed: 0.30,
            tone: 'brass',
            layer: 0,
        },
    ]),
    balanceWheel: Object.freeze({
        x: 640,
        y: 518,
        radius: 44,
        amplitude: 0.95,
        frequency: 5.5,
    }),
    jewels: Object.freeze([
        { x: 640, y: 396, radius: 9 },
        { x: 492, y: 348, radius: 7 },
        { x: 774, y: 332, radius: 6.5 },
        { x: 766, y: 472, radius: 6.5 },
        { x: 520, y: 488, radius: 5.5 },
        { x: 640, y: 254, radius: 5.5 },
        { x: 640, y: 518, radius: 6 },
    ]),
    screws: Object.freeze([
        { x: 470, y: 274, radius: 5.5, angle: 0.4 },
        { x: 810, y: 274, radius: 5.5, angle: 1.2 },
        { x: 452, y: 428, radius: 5.5, angle: 2.1 },
        { x: 828, y: 428, radius: 5.5, angle: 0.8 },
        { x: 568, y: 548, radius: 5.5, angle: 1.7 },
        { x: 712, y: 548, radius: 5.5, angle: 2.6 },
    ]),
});
