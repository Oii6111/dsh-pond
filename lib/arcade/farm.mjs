// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/farm/logic.ts
export const CROPS = {
    carrot: {
        name: '萝卜',
        growTicks: 4,
        seedCost: 5,
        sellPrice: 10,
        color: '#ff9e64'
    },
    tomato: {
        name: '番茄',
        growTicks: 6,
        seedCost: 8,
        sellPrice: 17,
        color: '#f7768e'
    },
    pumpkin: {
        name: '南瓜',
        growTicks: 9,
        seedCost: 12,
        sellPrice: 30,
        color: '#e0af68'
    }
};
export const CROP_ORDER = [
    'carrot',
    'tomato',
    'pumpkin'
];
export const LEVELS = [
    {
        cols: 4,
        rows: 4,
        target: 120,
        days: 8,
        droughtChance: 0.12
    },
    {
        cols: 4,
        rows: 4,
        target: 260,
        days: 10,
        droughtChance: 0.22
    },
    {
        cols: 5,
        rows: 4,
        target: 450,
        days: 11,
        droughtChance: 0.32
    },
    {
        cols: 5,
        rows: 5,
        target: 700,
        days: 12,
        droughtChance: 0.42
    },
    {
        cols: 6,
        rows: 5,
        target: 1000,
        days: 13,
        droughtChance: 0.52
    }
];
export const DAY_TICKS = 20;
export const TICK_MS = 550;
export const PRICE_PERIOD = 30;
export const PRICE_SWING = 0.4;
export const PRICE_NOISE = 0.15;
export const PRICE_MIN = 0.6;
export const PRICE_MAX = 1.4;
export const RAIN_CHANCE = 0.18;
export const START_MONEY = 40;
export const START_SEEDS = 3;
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function rollWeather(rng, droughtChance) {
    const r = rng();
    if (r < droughtChance) return 'drought';
    if (r < droughtChance + RAIN_CHANCE) return 'rain';
    return 'sunny';
}
export function computeMarketMult(tickTotal, rng) {
    const base = 1 + PRICE_SWING * Math.sin(2 * Math.PI * tickTotal / PRICE_PERIOD);
    const noise = (rng() - 0.5) * 2 * PRICE_NOISE;
    return Math.min(PRICE_MAX, Math.max(PRICE_MIN, base + noise));
}
export function seedBuyCost(state, crop) {
    return Math.max(1, Math.round(CROPS[crop].seedCost * state.marketMult));
}
export function cropSellPrice(state, crop) {
    return Math.round(CROPS[crop].sellPrice * state.marketMult);
}
export function createFarmState(seed, levelIndex) {
    const idx = Math.min(LEVELS.length - 1, Math.max(0, levelIndex));
    const level = LEVELS[idx];
    const rng = mulberry32(seed);
    const mult = computeMarketMult(0, rng);
    return {
        phase: 'playing',
        levelIndex: idx,
        day: 1,
        tickInDay: 0,
        tickTotal: 0,
        weather: rollWeather(rng, level.droughtChance),
        money: START_MONEY,
        marketMult: mult,
        marketHistory: [
            mult
        ],
        tiles: Array.from({
            length: level.cols * level.rows
        }, ()=>({
                state: 'wasteland',
                crop: null,
                waterCount: 0,
                waterNeed: 1,
                growth: 0
            })),
        seedStock: {
            carrot: START_SEEDS,
            tomato: 0,
            pumpkin: 0
        },
        selectedCrop: 'carrot',
        rng
    };
}
export function actOnTile(state, index) {
    if (state.phase !== 'playing') return 'busy';
    const tile = state.tiles[index];
    if (tile === undefined) return 'busy';
    if (tile.state === 'wasteland') {
        tile.state = 'tilled';
        return 'tilled';
    }
    if (tile.state === 'tilled') {
        if (state.seedStock[state.selectedCrop] <= 0) return 'no-seed';
        state.seedStock[state.selectedCrop] -= 1;
        tile.state = 'planted';
        tile.crop = state.selectedCrop;
        tile.waterCount = 0;
        tile.waterNeed = state.weather === 'drought' ? 2 : 1;
        tile.growth = 0;
        return 'planted';
    }
    if (tile.state === 'planted') {
        if (state.weather === 'rain') return 'rain-free';
        tile.waterCount += 1;
        return 'watered';
    }
    if (tile.state === 'mature') {
        const crop = tile.crop;
        if (crop !== null) state.money += cropSellPrice(state, crop);
        tile.state = 'tilled';
        tile.crop = null;
        tile.waterCount = 0;
        tile.waterNeed = 1;
        tile.growth = 0;
        if (state.money >= LEVELS[state.levelIndex].target) state.phase = 'won';
        return 'harvested';
    }
    return 'not-ready';
}
export function buySeed(state, crop) {
    if (state.phase !== 'playing') return false;
    const cost = seedBuyCost(state, crop);
    if (state.money < cost) return false;
    state.money -= cost;
    state.seedStock[crop] += 1;
    state.selectedCrop = crop;
    return true;
}
export function selectCrop(state, crop) {
    if (state.phase === 'playing') state.selectedCrop = crop;
}
export function tickFarm(state) {
    if (state.phase !== 'playing') return;
    state.tickTotal += 1;
    state.marketMult = computeMarketMult(state.tickTotal, state.rng);
    state.marketHistory.push(state.marketMult);
    for (const tile of state.tiles){
        if (tile.state === 'planted') {
            if (state.weather === 'rain') tile.waterCount = tile.waterNeed;
            if (tile.waterCount >= tile.waterNeed) tile.state = 'growing';
        }
        if (tile.state === 'growing') {
            tile.growth += 1;
            if (tile.crop !== null && tile.growth >= CROPS[tile.crop].growTicks) {
                tile.state = 'mature';
            }
        }
    }
    state.tickInDay += 1;
    if (state.tickInDay < DAY_TICKS) return;
    state.tickInDay = 0;
    const level = LEVELS[state.levelIndex];
    if (state.day >= level.days) {
        state.phase = state.money >= level.target ? 'won' : 'lost';
        return;
    }
    state.day += 1;
    state.weather = rollWeather(state.rng, level.droughtChance);
    for (const tile of state.tiles){
        if (tile.state === 'planted') {
            tile.waterNeed = state.weather === 'drought' ? 2 : 1;
        }
    }
}
