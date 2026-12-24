// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/burger/logic.ts
export const BUN = 'bun';
export const FILLINGS = [
    'lettuce',
    'patty',
    'cheese',
    'tomato',
    'onion',
    'pickle'
];
export const TOTAL_ORDERS = 15;
export const START_HEARTS = 3;
export const BASE_SCORE = 100;
export const BONUS_PER_SEC = 10;
export const COOK_MS = 20000;
export const SHOW_START_MS = 2500;
export const SHOW_STEP_MS = 100;
export const SHOW_MIN_MS = 1200;
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function createBurgerState(seed) {
    const state = {
        phase: 'showing',
        orderIndex: 1,
        ordersServed: 0,
        hearts: START_HEARTS,
        score: 0,
        order: [],
        stacked: [],
        showElapsedMs: 0,
        showMs: 0,
        timeLeftMs: COOK_MS,
        rng: mulberry32(seed)
    };
    generateOrder(state);
    return state;
}
export function orderLength(orderIndex) {
    return Math.min(6, Math.max(3, 3 + Math.floor((orderIndex - 1) / 4)));
}
export function showWindowMs(orderIndex) {
    return Math.max(SHOW_MIN_MS, SHOW_START_MS - (orderIndex - 1) * SHOW_STEP_MS);
}
export function generateOrder(state) {
    const length = orderLength(state.orderIndex);
    const order = [
        BUN
    ];
    for(let i = 1; i < length - 1; i += 1){
        order.push(FILLINGS[Math.floor(state.rng() * FILLINGS.length)]);
    }
    order.push(BUN);
    state.order = order;
    state.stacked = [];
    state.phase = 'showing';
    state.showElapsedMs = 0;
    state.showMs = showWindowMs(state.orderIndex);
    state.timeLeftMs = COOK_MS;
}
export function skipShow(state) {
    if (state.phase !== 'showing') return false;
    state.phase = 'building';
    state.timeLeftMs = COOK_MS;
    return true;
}
function serve(state) {
    state.score += BASE_SCORE + BONUS_PER_SEC * Math.floor(state.timeLeftMs / 1000);
    state.ordersServed += 1;
    if (state.ordersServed >= TOTAL_ORDERS) {
        state.phase = 'over';
        return;
    }
    state.orderIndex += 1;
    generateOrder(state);
}
function voidOrder(state) {
    state.hearts -= 1;
    if (state.hearts <= 0) {
        state.phase = 'over';
        return;
    }
    generateOrder(state);
}
export function stackIngredient(state, ingredient) {
    if (state.phase !== 'building') return 'ignored';
    if (state.order[state.stacked.length] !== ingredient) {
        voidOrder(state);
        return 'wrong';
    }
    state.stacked.push(ingredient);
    if (state.stacked.length >= state.order.length) {
        serve(state);
        return 'served';
    }
    return 'correct';
}
export function tickBurger(state, dtMs) {
    if (state.phase === 'over') return 'none';
    if (state.phase === 'showing') {
        state.showElapsedMs += dtMs;
        if (state.showElapsedMs >= state.showMs) {
            state.phase = 'building';
            state.timeLeftMs = COOK_MS;
            return 'show-done';
        }
        return 'none';
    }
    state.timeLeftMs -= dtMs;
    if (state.timeLeftMs <= 0) {
        voidOrder(state);
        if (state.hearts <= 0) return 'over';
        return 'timeout';
    }
    return 'none';
}
