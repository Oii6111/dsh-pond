// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/colormix/logic.ts
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export const PRIMARIES = [
    [
        242,
        64,
        51
    ],
    [
        242,
        217,
        64
    ],
    [
        64,
        115,
        217
    ]
];
export const LEVELS = [
    {
        label: 'L1',
        maxDrops: 6,
        threshold: 60
    },
    {
        label: 'L2',
        maxDrops: 5,
        threshold: 48
    },
    {
        label: 'L3',
        maxDrops: 5,
        threshold: 38
    },
    {
        label: 'L4',
        maxDrops: 4,
        threshold: 30
    },
    {
        label: 'L5',
        maxDrops: 4,
        threshold: 22
    }
];
export function mixColor(drops) {
    if (drops.length === 0) return [
        0,
        0,
        0
    ];
    let lr = 1;
    let ly = 1;
    let lb = 1;
    let n = 0;
    for (const drop of drops){
        const primary = PRIMARIES[drop];
        if (primary === undefined) continue;
        lr *= Math.max(1, primary[0]) / 255;
        ly *= Math.max(1, primary[1]) / 255;
        lb *= Math.max(1, primary[2]) / 255;
        n += 1;
    }
    if (n === 0) return [
        0,
        0,
        0
    ];
    const geo = (v)=>Math.round(Math.pow(v, 1 / n) * 255);
    return [
        geo(lr),
        geo(ly),
        geo(lb)
    ];
}
export function colorDistance(a, b) {
    return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}
export function isWithinThreshold(distance, threshold) {
    return distance <= threshold;
}
export function scoreFor(distance, threshold, remaining) {
    const accuracy = Math.max(0, 1 - distance / threshold);
    return 100 + remaining * 30 + Math.round(accuracy * 50);
}
export function nameFor(rgb) {
    const [r, y, b] = rgb;
    const max = Math.max(r, y, b);
    const min = Math.min(r, y, b);
    if (max - min < 24) return '灰';
    const d = max - min;
    let hue;
    if (max === r) hue = 60 * ((y - b) / d % 6);
    else if (max === y) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - y) / d + 4);
    if (hue < 0) hue += 360;
    if (hue < 15 || hue >= 345) return '红';
    if (hue < 40) return '橙';
    if (hue < 70) return '黄';
    if (hue < 165) return '绿';
    if (hue < 200) return '青';
    if (hue < 260) return '蓝';
    if (hue < 300) return '紫';
    return '粉';
}
export function makeLevel(seed, levelIdx) {
    const config = LEVELS[levelIdx];
    const rng = mulberry32((seed ^ Math.imul(levelIdx + 1, 0x9e3779b9)) >>> 0);
    const maxTotal = Math.max(2, config.maxDrops - 1);
    let recipe = [];
    for(let attempt = 0; attempt < 64; attempt += 1){
        const total = 2 + Math.floor(rng() * (maxTotal - 1));
        recipe = [];
        for(let i = 0; i < total; i += 1)recipe.push(Math.floor(rng() * 3));
        if (new Set(recipe).size >= 2) break;
    }
    const target = mixColor(recipe);
    return {
        target,
        name: nameFor(target),
        recipe,
        config
    };
}
