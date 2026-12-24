// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/pottery/engine.ts
export const BASE_R = 46;
export const MIN_R = 16;
export const MAX_R = 118;
export const PUSH_RATE = 40;
export const SLUMP_RATE = 3.2;
export const CRACK_MARGIN = 16;
export const CRACK_RATE = 0.7;
export const REPAIR_RATE = 0.55;
export const CRACK_PENALTY = 9;
export const PIECES_PER_LEVEL = 3;
export const LEVEL_COUNT = 5;
export const LEVELS = [
    {
        bands: 12,
        tolerance: 9,
        threshold: 6,
        amp: 1
    },
    {
        bands: 14,
        tolerance: 7.5,
        threshold: 5,
        amp: 0.88
    },
    {
        bands: 16,
        tolerance: 6,
        threshold: 4,
        amp: 0.78
    },
    {
        bands: 18,
        tolerance: 5,
        threshold: 3.4,
        amp: 0.7
    },
    {
        bands: 20,
        tolerance: 4.2,
        threshold: 2.9,
        amp: 0.64
    }
];
export function levelConfig(level) {
    return LEVELS[((level - 1) % LEVELS.length + LEVELS.length) % LEVELS.length];
}
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x9e3779f5 >>> 0;
        let t = a;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function generateTarget(rng, level) {
    const cfg = levelConfig(level);
    const n = cfg.bands;
    const a1 = (12 + rng() * 18) * cfg.amp;
    const a2 = (4 + rng() * 10) * cfg.amp;
    const f1 = 1 + Math.floor(rng() * 2);
    const f2 = 3 + Math.floor(rng() * 3);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const out = [];
    for(let i = 0; i < n; i += 1){
        const u = i / (n - 1);
        const r = BASE_R + a1 * Math.sin(u * Math.PI * f1 + p1) + a2 * Math.sin(u * Math.PI * f2 + p2);
        out.push(Math.min(MAX_R - 8, Math.max(MIN_R + 4, r)));
    }
    return out;
}
function startLevel(state) {
    const cfg = levelConfig(state.level);
    state.target = generateTarget(state.rng, state.level);
    state.bands = new Array(cfg.bands).fill(BASE_R);
    state.crack = new Array(cfg.bands).fill(0);
    state.workBand = 0;
    state.piece = 0;
    state.fired = 0;
    state.results = [];
}
export function createState(rng, level = 1) {
    const state = {
        level,
        piece: 0,
        bands: [],
        crack: [],
        target: [],
        workBand: 0,
        fired: 0,
        results: [],
        score: 0,
        over: false,
        win: false,
        rng
    };
    startLevel(state);
    return state;
}
export function evaluateError(state) {
    let sum = 0;
    for(let i = 0; i < state.bands.length; i += 1){
        sum += Math.abs(state.bands[i] - state.target[i]) + state.crack[i] * CRACK_PENALTY;
    }
    return sum / state.bands.length;
}
export function step(state, dt, press, bandDelta) {
    if (state.over || state.win) return;
    const n = state.bands.length;
    state.workBand = Math.min(n - 1, Math.max(0, state.workBand + bandDelta));
    for(let i = 0; i < n; i += 1){
        const t = state.target[i];
        if (press && i === state.workBand) {
            const r = Math.min(MAX_R, state.bands[i] + PUSH_RATE * dt);
            state.bands[i] = r;
            if (r > t + CRACK_MARGIN) {
                state.crack[i] = Math.min(1, state.crack[i] + CRACK_RATE * dt);
            }
        } else {
            if (state.bands[i] > t) {
                state.bands[i] = Math.max(t, state.bands[i] - SLUMP_RATE * dt);
            }
            if (state.crack[i] > 0) {
                state.crack[i] = Math.max(0, state.crack[i] - REPAIR_RATE * dt);
            }
        }
    }
}
export function firePiece(state) {
    if (state.over || state.win || state.fired >= PIECES_PER_LEVEL) return;
    const avg = evaluateError(state);
    state.results.push(avg);
    state.fired += 1;
    state.score += Math.max(0, Math.round(100 - avg * 10));
    const cfg = levelConfig(state.level);
    if (state.fired < PIECES_PER_LEVEL) {
        state.piece += 1;
        state.target = generateTarget(state.rng, state.level);
        state.bands = new Array(cfg.bands).fill(BASE_R);
        state.crack = new Array(cfg.bands).fill(0);
        state.workBand = 0;
        return;
    }
    const levelAvg = state.results.reduce((a, b)=>a + b, 0) / state.results.length;
    if (levelAvg > cfg.threshold) {
        state.over = true;
        return;
    }
    if (state.level >= LEVEL_COUNT) {
        state.win = true;
    } else {
        state.level += 1;
        startLevel(state);
    }
}
