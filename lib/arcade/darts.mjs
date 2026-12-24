// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/darts/logic.ts
export const LOGICAL_W = 480;
export const LOGICAL_H = 340;
export const BOARD_R = 138;
export const SECTORS = [
    20,
    1,
    18,
    4,
    13,
    6,
    10,
    15,
    2,
    17,
    3,
    19,
    7,
    16,
    8,
    11,
    14,
    9,
    12,
    5
];
export const DOUBLE_OUTER = 1;
export const DOUBLE_INNER = 162 / 170;
export const TRIPLE_OUTER = 107 / 170;
export const TRIPLE_INNER = 99 / 170;
export const BULL_OUTER = 15.9 / 170;
export const BULL_INNER = 6.35 / 170;
export const START_SCORE = 501;
export const DARTS_PER_TURN = 3;
export const MAX_ROUNDS = 5;
export const DRIFT_AMPL = 0.05;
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
export function scoreAt(dx, dy) {
    const r = Math.hypot(dx, dy);
    if (r > DOUBLE_OUTER) return {
        sector: 0,
        ring: 'miss',
        points: 0
    };
    if (r <= BULL_INNER) return {
        sector: 50,
        ring: 'bull50',
        points: 50
    };
    if (r <= BULL_OUTER) return {
        sector: 25,
        ring: 'bull25',
        points: 25
    };
    let a = Math.atan2(dx, -dy);
    if (a < 0) a += Math.PI * 2;
    const sectorAngle = Math.PI * 2 / SECTORS.length;
    const idx = Math.floor((a + sectorAngle / 2) / sectorAngle) % SECTORS.length;
    const sector = SECTORS[idx];
    if (r >= DOUBLE_INNER) return {
        sector,
        ring: 'double',
        points: sector * 2
    };
    if (r >= TRIPLE_INNER && r <= TRIPLE_OUTER) return {
        sector,
        ring: 'triple',
        points: sector * 3
    };
    return {
        sector,
        ring: 'single',
        points: sector
    };
}
export function driftAt(state, t) {
    const [p0, p1, p2, p3] = state.driftPhase;
    const dx = DRIFT_AMPL * (Math.sin(t * 1.7 + p0) * 0.6 + Math.sin(t * 3.1 + p1) * 0.4);
    const dy = DRIFT_AMPL * (Math.sin(t * 2.3 + p2) * 0.6 + Math.sin(t * 4.7 + p3) * 0.4);
    return {
        dx,
        dy
    };
}
export function createDartsState(seed, vsAI) {
    const rng = mulberry32(seed);
    const phase = [
        rng() * Math.PI * 2,
        rng() * Math.PI * 2,
        rng() * Math.PI * 2,
        rng() * Math.PI * 2
    ];
    return {
        seed,
        rng,
        vsAI,
        driftPhase: phase,
        round: 1,
        turn: 'human',
        human: {
            remaining: START_SCORE,
            turnStart: START_SCORE
        },
        ai: {
            remaining: START_SCORE,
            turnStart: START_SCORE
        },
        dartIndex: 0,
        marks: [],
        lastResult: null,
        lastBust: false,
        winner: null
    };
}
const CHECKOUT_TABLE = {
    170: 'T20 T20 红心',
    167: 'T20 T19 红心',
    164: 'T20 T18 红心',
    161: 'T20 T17 红心',
    160: 'T20 T20 D20',
    158: 'T20 T20 D19',
    157: 'T20 T19 D20',
    156: 'T20 T20 D18',
    155: 'T20 T19 D19',
    154: 'T20 T18 D20',
    153: 'T20 T19 D18',
    152: 'T20 T16 D20',
    151: 'T20 T17 D20',
    150: 'T20 T18 D18',
    149: 'T20 T19 D16',
    148: 'T20 T16 D20',
    141: 'T20 T15 D18',
    140: 'T20 T20 D10',
    137: 'T20 T19 D11',
    136: 'T20 T20 D8',
    132: 'T20 T16 D12',
    130: 'T20 T20 D5',
    128: 'T18 T14 D16',
    126: 'T19 T19 D6',
    125: '25 T20 D20',
    121: 'T20 T11 D14',
    118: 'T20 T18 D2',
    117: 'T20 S19 D20',
    114: 'T20 S18 D20',
    111: 'T20 S19 D17',
    110: 'T20 S18 D17',
    107: 'T19 S18 D16',
    104: 'T18 S18 D16',
    101: 'T17 S16 D18',
    100: 'T20 D20',
    98: 'T20 D19',
    96: 'T20 D18',
    90: 'T20 D15',
    85: 'T19 D14',
    81: 'T19 D12',
    77: 'T19 D10',
    73: 'T19 D8',
    69: 'T19 D6',
    65: '25 D20',
    60: 'T20',
    57: 'S17 D20',
    54: 'S14 D20',
    51: 'S11 D20',
    48: 'S16 D16',
    45: 'S13 D16',
    42: 'S10 D16',
    39: 'S7 D16',
    36: 'D18',
    34: 'D17',
    33: 'S1 D16',
    30: 'D15',
    28: 'D14',
    26: 'D13',
    24: 'D12',
    22: 'D11',
    20: 'D10',
    18: 'D9',
    16: 'D8',
    12: 'D6',
    10: 'D5',
    8: 'D4',
    6: 'D3',
    4: 'D2',
    2: 'D1'
};
export function checkoutHint(remaining) {
    if (remaining > 170 || remaining < 2) return null;
    if (remaining === 50) return '红心';
    if (remaining <= 40 && remaining % 2 === 0) return 'D' + (remaining / 2).toString();
    const hit = CHECKOUT_TABLE[remaining];
    return hit !== undefined ? hit : null;
}
export function aiAim(remaining, rng) {
    if (remaining === 50) return {
        x: 0,
        y: 0
    };
    if (remaining % 2 === 0 && remaining / 2 >= 2 && remaining / 2 <= 20) {
        return sectorPoint(remaining / 2, 'double');
    }
    const pick = rng();
    if (pick < 0.55) return sectorPoint(20, 'triple');
    if (pick < 0.85) return sectorPoint(20, 'single');
    return sectorPoint(SECTORS[Math.floor(rng() * SECTORS.length)], 'single');
}
export function sectorPoint(sector, ring) {
    const idx = SECTORS.indexOf(sector);
    const a = (idx < 0 ? 0 : idx) * Math.PI * 2 / SECTORS.length;
    let r = (TRIPLE_OUTER + DOUBLE_INNER) / 2;
    if (ring === 'double') r = (DOUBLE_INNER + DOUBLE_OUTER) / 2;
    if (ring === 'triple') r = (TRIPLE_INNER + TRIPLE_OUTER) / 2;
    return {
        x: Math.sin(a) * r,
        y: -Math.cos(a) * r
    };
}
function applyThrow(state, player, who, res) {
    const next = player.remaining - res.points;
    const isDoubleOut = res.ring === 'double' || res.ring === 'bull50';
    res.checkout = next === 0 && isDoubleOut;
    res.bust = next < 0 || next === 0 && !isDoubleOut || next === 1;
    state.lastResult = res;
    state.marks.push({
        x: res.x,
        y: res.y,
        player: who
    });
    if (res.checkout) {
        player.remaining = 0;
        state.winner = who;
        state.lastBust = false;
        return;
    }
    if (res.bust) {
        player.remaining = player.turnStart;
        state.lastBust = true;
        endTurn(state, who);
        return;
    }
    player.remaining = next;
    state.lastBust = false;
    state.dartIndex += 1;
    if (state.dartIndex >= DARTS_PER_TURN) endTurn(state, who);
}
function endTurn(state, who) {
    state.dartIndex = 0;
    if (!state.vsAI) {
        nextHumanRound(state);
        return;
    }
    if (who === 'human') {
        state.turn = 'ai';
        state.ai.turnStart = state.ai.remaining;
    } else {
        state.turn = 'human';
        nextHumanRound(state);
    }
}
function nextHumanRound(state) {
    state.marks = [];
    if (state.round >= MAX_ROUNDS) {
        settleByRemaining(state);
        return;
    }
    state.round += 1;
    state.turn = 'human';
    state.human.turnStart = state.human.remaining;
    state.lastBust = false;
}
function settleByRemaining(state) {
    state.winner = state.human.remaining < state.ai.remaining ? 'human' : state.ai.remaining < state.human.remaining ? 'ai' : 'draw';
}
export function throwDart(state, aimX, aimY, t) {
    if (state.winner !== null || state.turn !== 'human') return null;
    const d = driftAt(state, t);
    const x = aimX + d.dx;
    const y = aimY + d.dy;
    const hit = scoreAt(x, y);
    const res = {
        x,
        y,
        sector: hit.sector,
        ring: hit.ring,
        points: hit.points,
        bust: false,
        checkout: false
    };
    applyThrow(state, state.human, 'human', res);
    return res;
}
export function runAiTurn(state) {
    if (state.winner !== null || state.turn !== 'ai') return [];
    state.marks = [];
    const out = [];
    while(state.turn === 'ai' && state.winner === null){
        const aim = aiAim(state.ai.remaining, state.rng);
        const t = state.rng() * 1000;
        const d = driftAt(state, t);
        const jx = (state.rng() + state.rng() + state.rng() - 1.5) / 1.5 * 0.09;
        const jy = (state.rng() + state.rng() + state.rng() - 1.5) / 1.5 * 0.09;
        const x = aim.x + d.dx + jx;
        const y = aim.y + d.dy + jy;
        const hit = scoreAt(x, y);
        const res = {
            x,
            y,
            sector: hit.sector,
            ring: hit.ring,
            points: hit.points,
            bust: false,
            checkout: false
        };
        applyThrow(state, state.ai, 'ai', res);
        out.push(res);
    }
    return out;
}
