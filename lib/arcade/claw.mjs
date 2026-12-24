// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/claw/logic.ts
export const W = 640;
export const H = 520;
export const CABINET = {
    left: 92,
    right: 486,
    railY: 96,
    floorY: 440,
    chuteX: 572
};
export const COINS_PER_ROUND = 5;
export const TOTAL_ROUNDS = 3;
export const DROP_DEPTH = 320;
export const X_CYCLE_MS = 2600;
export const Z_CYCLE_MS = 1800;
export const PEND_CYCLE_MS = 1250;
const DROP_SPEED = 300;
const LIFT_SPEED = 280;
const SLIDE_SPEED = 250;
export const DOLL_KINDS = [
    {
        name: '大熊',
        size: 34,
        value: 100
    },
    {
        name: '中娃',
        size: 24,
        value: 220
    },
    {
        name: '钥匙扣',
        size: 15,
        value: 450
    }
];
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 >>> 0;
        let t = a;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function dollY(doll) {
    return CABINET.floorY - 22 - doll.z * 62;
}
export function swingAmplitude(totalGrabs, round) {
    return Math.min(60, 8 + totalGrabs * 7 + round * 14);
}
export function swingDx(state) {
    return swingAmplitude(state.totalGrabs, state.round) * Math.sin(state.pendPhase);
}
export function grabChance(size, offset) {
    const reach = Math.max(6, size + 20);
    const centered = Math.max(0, 1 - Math.max(0, offset) / reach);
    const sizeBoost = 0.5 + size / 60;
    return Math.min(0.96, Math.max(0.03, centered * sizeBoost));
}
export function slipChance(size, offset, round) {
    const base = Math.max(0, offset) / (size + 24) * 0.8;
    return Math.min(0.85, Math.max(0.04, base + round * 0.06));
}
export function layoutDolls(rng, round, firstId) {
    const shrink = 1 - round * 0.16;
    const dolls = [];
    const rows = [
        {
            z: 0.82,
            count: 3
        },
        {
            z: 0.14,
            count: 3
        }
    ];
    let id = firstId;
    for (const row of rows){
        const span = CABINET.right - CABINET.left - 60;
        for(let i = 0; i < row.count; i += 1){
            const kind = Math.floor(rng() * DOLL_KINDS.length) % DOLL_KINDS.length;
            const base = DOLL_KINDS[kind];
            const jitter = (rng() - 0.5) * 26;
            const x = CABINET.left + 30 + span / (row.count - 1) * i + jitter;
            dolls.push({
                id,
                x: Math.min(CABINET.right - 24, Math.max(CABINET.left + 24, x)),
                z: row.z,
                kind,
                size: Math.round(base.size * shrink),
                value: base.value
            });
            id += 1;
        }
    }
    return dolls;
}
export function createClaw(seed, run = 0) {
    const rng = mulberry32(seed * 374761393 + run * 668265263 >>> 0);
    return {
        phase: 'aimX',
        round: 0,
        coinsLeft: COINS_PER_ROUND,
        score: 0,
        totalGrabs: 0,
        clawX: CABINET.left,
        clawZ: 0,
        lockedX: CABINET.left,
        lockedZ: 0,
        dropY: 0,
        carrying: null,
        slipRoll: 0,
        lastOff: 0,
        slipDone: false,
        dolls: layoutDolls(rng, 0, 1),
        events: [],
        rng,
        timeMs: 0,
        animMs: 0,
        pendPhase: 0,
        nextId: 7
    };
}
export function pickTarget(state, dx) {
    let best = null;
    let bestDist = Infinity;
    for (const doll of state.dolls){
        const off = Math.abs(doll.x - (state.lockedX + dx));
        if (off > doll.size + 26) continue;
        const dist = off + Math.abs(doll.z - state.lockedZ) * 160;
        if (dist < bestDist) {
            bestDist = dist;
            best = doll;
        }
    }
    return best;
}
function finishCoin(state) {
    state.carrying = null;
    state.dropY = 0;
    state.clawZ = 0;
    if (state.coinsLeft > 0) {
        state.phase = 'aimX';
        return;
    }
    state.round += 1;
    if (state.round >= TOTAL_ROUNDS) {
        state.phase = 'over';
        state.events.push({
            type: 'over',
            score: state.score
        });
        return;
    }
    state.dolls = layoutDolls(state.rng, state.round, state.nextId);
    state.nextId += state.dolls.length;
    state.coinsLeft = COINS_PER_ROUND;
    state.phase = 'aimX';
    state.events.push({
        type: 'roundStart',
        round: state.round
    });
}
export function pressClaw(state) {
    if (state.phase === 'aimX') {
        state.lockedX = state.clawX;
        state.phase = 'aimZ';
        state.events.push({
            type: 'lockX',
            x: state.lockedX
        });
        return;
    }
    if (state.phase === 'aimZ') {
        state.lockedZ = state.clawZ;
        state.phase = 'drop';
        state.coinsLeft -= 1;
        state.carrying = null;
        state.slipDone = false;
        state.lastOff = 0;
        state.events.push({
            type: 'lockZ',
            z: state.lockedZ
        });
    }
}
export function stepClaw(state, dtMs) {
    state.events.length = 0;
    const dt = dtMs / 1000;
    state.timeMs += dtMs;
    state.animMs += dtMs;
    state.pendPhase += Math.PI * 2 * dtMs / PEND_CYCLE_MS;
    if (state.phase === 'aimX') {
        const mid = (CABINET.left + CABINET.right) / 2;
        const half = (CABINET.right - CABINET.left) / 2;
        state.clawX = mid + half * Math.sin(Math.PI * 2 * state.timeMs / X_CYCLE_MS);
        return;
    }
    if (state.phase === 'aimZ') {
        state.clawZ = 0.5 + 0.5 * Math.sin(Math.PI * 2 * state.timeMs / Z_CYCLE_MS);
        return;
    }
    if (state.phase === 'drop') {
        state.dropY = Math.min(DROP_DEPTH, state.dropY + DROP_SPEED * dt);
        if (state.dropY < DROP_DEPTH) return;
        const dx = swingDx(state);
        const target = pickTarget(state, dx);
        if (target === null) {
            state.events.push({
                type: 'miss',
                x: state.lockedX + dx,
                y: CABINET.floorY - 30
            });
            state.phase = 'carry';
            state.carrying = null;
            return;
        }
        const off = Math.abs(target.x - (state.lockedX + dx));
        state.lastOff = off;
        if (state.rng() < grabChance(target.size, off)) {
            state.carrying = target;
            state.dolls = state.dolls.filter((d)=>d.id !== target.id);
            state.slipRoll = state.rng();
            state.slipDone = false;
            state.events.push({
                type: 'grab',
                x: target.x,
                y: dollY(target),
                value: target.value
            });
        } else {
            state.events.push({
                type: 'miss',
                x: state.lockedX + dx,
                y: dollY(target)
            });
        }
        state.phase = 'carry';
        return;
    }
    if (state.phase === 'carry') {
        if (state.dropY > 0) {
            state.dropY = Math.max(0, state.dropY - LIFT_SPEED * dt);
            if (state.carrying !== null && !state.slipDone && state.dropY <= DROP_DEPTH / 2) {
                state.slipDone = true;
                if (state.slipRoll < slipChance(state.carrying.size, state.lastOff, state.round)) {
                    state.events.push({
                        type: 'slip',
                        x: state.clawX,
                        y: CABINET.railY + state.dropY + 30,
                        value: state.carrying.value
                    });
                    state.carrying = null;
                }
            }
            return;
        }
        const remain = CABINET.chuteX - state.clawX;
        const stepLen = SLIDE_SPEED * dt;
        if (Math.abs(remain) <= stepLen) {
            state.clawX = CABINET.chuteX;
            if (state.carrying !== null) {
                const value = state.carrying.value;
                state.score += value;
                state.totalGrabs += 1;
                state.dolls = state.dolls.filter((d)=>d.id !== state.carrying.id);
                state.events.push({
                    type: 'score',
                    x: CABINET.chuteX,
                    y: CABINET.floorY - 26,
                    value
                });
            }
            finishCoin(state);
            return;
        }
        state.clawX += Math.sign(remain) * stepLen;
    }
}
