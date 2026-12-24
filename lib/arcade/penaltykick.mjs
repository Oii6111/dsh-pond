// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/penaltykick/logic.ts
export const REGULATION_KICKS = 5;
export const MIN_POWER = 0.3;
export const MAX_POWER = 1.0;
export const MISS_THRESHOLD = 0.75;
export const MISS_CAP = 0.15;
export const ZONE_LABELS = [
    '左上',
    '右上',
    '左中',
    '右中',
    '左下',
    '右下'
];
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function clampPower(power) {
    return Math.min(MAX_POWER, Math.max(MIN_POWER, power));
}
export function missProbability(power) {
    if (power <= MISS_THRESHOLD) return 0;
    return Math.min(MISS_CAP, (power - MISS_THRESHOLD) * 0.6);
}
export function saveProbability(power) {
    return 0.92 - 0.62 * power;
}
export function resolveShot(shot, counterZone, rng) {
    if (rng() < missProbability(shot.power)) return 'miss';
    if (counterZone === shot.zone && rng() < saveProbability(shot.power)) return 'saved';
    return 'goal';
}
export function keeperPickZone(history, rng) {
    const weights = [
        1,
        1,
        1,
        1,
        1,
        1
    ];
    for (const zone of history)weights[zone] = weights[zone] + 1.6;
    for(let i = 0; i < 6; i += 1)weights[i] = weights[i] + rng() * 3.0;
    let best = 0;
    for(let i = 1; i < 6; i += 1){
        if (weights[i] > weights[best]) best = i;
    }
    return best;
}
export function planAiShot(level, rng) {
    const cornerBias = Math.min(1.2, (level - 1) * 0.15);
    const weights = [
        1 + cornerBias,
        1 + cornerBias,
        1,
        1,
        1,
        1
    ];
    let r = rng() * 6 + cornerBias * 2;
    let zone = 5;
    for(let i = 0; i < 6; i += 1){
        if (r < weights[i]) {
            zone = i;
            break;
        }
        r -= weights[i];
    }
    const power = clampPower(0.55 + 0.45 * rng());
    return {
        zone,
        power
    };
}
export function preReadHint(shot, level, rng) {
    const trueProb = Math.max(0.5, 0.75 - (level - 1) * 0.05);
    if (rng() < trueProb) return shot.zone;
    const d = Math.floor(rng() * 5);
    return d < shot.zone ? d : d + 1;
}
export function newMatch(seed, level) {
    return {
        seed,
        level: Math.max(1, Math.floor(level)),
        round: 1,
        suddenDeath: false,
        phase: 'shoot',
        playerGoals: 0,
        aiGoals: 0,
        playerSaves: 0,
        history: [],
        records: [],
        aiShot: null,
        hint: null,
        outcome: null,
        rng: mulberry32(seed)
    };
}
function kicksTaken(state, shooter) {
    let n = 0;
    for (const record of state.records){
        if (record.shooter === shooter) n += 1;
    }
    return n;
}
function kicksLeft(state, shooter) {
    if (!state.suddenDeath) {
        return Math.max(0, REGULATION_KICKS - kicksTaken(state, shooter));
    }
    const kickedThisPair = state.records.some((r)=>r.shooter === shooter && r.suddenDeath && r.round === state.round);
    return kickedThisPair ? 0 : 1;
}
function advanceAfterKick(state) {
    const diff = state.playerGoals - state.aiGoals;
    const decided = diff > kicksLeft(state, 'ai') || -diff > kicksLeft(state, 'player');
    if (decided) {
        state.phase = 'over';
        state.outcome = diff > 0 ? 'win' : 'lose';
        return;
    }
    if (!state.suddenDeath && kicksTaken(state, 'player') >= REGULATION_KICKS && kicksTaken(state, 'ai') >= REGULATION_KICKS) {
        state.suddenDeath = true;
    }
    if (kicksTaken(state, 'player') === kicksTaken(state, 'ai')) state.round += 1;
    state.phase = 'shoot';
}
export function confirmShoot(state, zone, power) {
    if (state.phase !== 'shoot') throw new Error('penaltykick: 只能在罚球阶段射门');
    const shot = {
        zone,
        power: clampPower(power)
    };
    const keeperZone = keeperPickZone(state.history, state.rng);
    const result = resolveShot(shot, keeperZone, state.rng);
    const record = {
        shooter: 'player',
        shot,
        counter: keeperZone,
        result,
        round: state.round,
        suddenDeath: state.suddenDeath
    };
    state.records.push(record);
    state.history.push(zone);
    if (result === 'goal') state.playerGoals += 1;
    state.aiShot = planAiShot(state.level, state.rng);
    state.hint = preReadHint(state.aiShot, state.level, state.rng);
    state.phase = 'keep';
    return record;
}
export function confirmDive(state, zone) {
    if (state.phase !== 'keep' || state.aiShot === null) {
        throw new Error('penaltykick: 只能在扑救阶段扑救');
    }
    const shot = state.aiShot;
    const result = resolveShot(shot, zone, state.rng);
    const record = {
        shooter: 'ai',
        shot,
        counter: zone,
        result,
        round: state.round,
        suddenDeath: state.suddenDeath
    };
    state.records.push(record);
    if (result === 'goal') state.aiGoals += 1;
    else if (result === 'saved') state.playerSaves += 1;
    state.aiShot = null;
    state.hint = null;
    advanceAfterKick(state);
    return record;
}
export function matchScore(state) {
    if (state.phase !== 'over') return 0;
    const base = state.playerGoals * 50 + state.playerSaves * 40;
    return state.outcome === 'win' ? base + 150 + (state.level - 1) * 10 : Math.floor(base / 2);
}
export function replayMatch(seed, level, actions) {
    const state = newMatch(seed, level);
    for (const action of actions){
        if (state.phase === 'over') break;
        if (state.phase === 'shoot') confirmShoot(state, action.zone, action.power);
        else confirmDive(state, action.zone);
    }
    return state;
}
