// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/fishing/logic.ts
export const W = 480;
export const H = 600;
export const WATER_Y = 140;
export const ROUND_MS = 120_000;
export const MAX_BREAKS = 3;
export const BITE_MS = 1600;
export const DIST_START = 100;
export const DIST_ESCAPE = 135;
export const TENSION_MAX = 100;
export const REEL_SPEED = 13;
export const TENSION_FALL = 58;
export const TENSION_GAIN = 1.9;
export const REEL_EASE = 22;
export const HOLD_MIN_GAIN = 7;
export const FLOAT_MS = 1400;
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
export const FISH_KINDS = [
    {
        name: '小鲫鱼',
        wMin: 1,
        wMax: 3,
        pull: 26,
        omega: 1.6,
        stamina: 34,
        factor: 10
    },
    {
        name: '鲤鱼',
        wMin: 3,
        wMax: 8,
        pull: 36,
        omega: 2.1,
        stamina: 55,
        factor: 8
    },
    {
        name: '大嘴鲈',
        wMin: 5,
        wMax: 12,
        pull: 44,
        omega: 2.6,
        stamina: 70,
        factor: 9
    },
    {
        name: '金枪鱼',
        wMin: 20,
        wMax: 45,
        pull: 62,
        omega: 3.0,
        stamina: 120,
        factor: 12
    },
    {
        name: '灰鲨',
        wMin: 15,
        wMax: 30,
        pull: 80,
        omega: 3.8,
        stamina: 105,
        factor: 15
    }
];
function nextWait(rng) {
    return 1500 + rng() * 3000;
}
function rollFish(rng) {
    const kind = Math.floor(rng() * FISH_KINDS.length);
    const spec = FISH_KINDS[kind];
    const weight = Math.round((spec.wMin + rng() * (spec.wMax - spec.wMin)) * 10) / 10;
    const stamina = spec.stamina * (0.85 + rng() * 0.3);
    return {
        kind,
        weight,
        phase: rng() * Math.PI * 2,
        stamina,
        staminaMax: stamina
    };
}
export function createFishing(seed, round = 1) {
    const rng = mulberry32(Math.floor(seed) * 37 + round * 101 >>> 0);
    return {
        t: 0,
        timeLeft: ROUND_MS,
        score: 0,
        breaks: 0,
        catches: 0,
        phase: 'idle',
        waitMs: nextWait(rng),
        biteMs: 0,
        fish: null,
        fightT: 0,
        distance: DIST_START,
        tension: 0,
        pullNow: 0,
        holding: false,
        events: [],
        floats: [],
        rng
    };
}
export const BOBBER_X = W * 0.42;
export function pullOf(fish, fightT) {
    const spec = FISH_KINDS[fish.kind % FISH_KINDS.length];
    const wave = 0.62 + 0.38 * Math.sin(fightT / 1000 * spec.omega + fish.phase);
    const vigor = Math.max(0.18, fish.stamina / fish.staminaMax);
    return Math.max(2, spec.pull * wave * (0.35 + 0.65 * vigor));
}
export function escapeSpeed(fish, pull) {
    const vigor = Math.max(0.1, fish.stamina / fish.staminaMax);
    return 1.5 + pull / TENSION_MAX * 6 * vigor;
}
export function catchPoints(fish) {
    return Math.round(fish.weight * FISH_KINDS[fish.kind % FISH_KINDS.length].factor);
}
function toIdle(state) {
    state.phase = 'idle';
    state.waitMs = nextWait(state.rng);
    state.biteMs = 0;
    state.fish = null;
    state.fightT = 0;
    state.tension = 0;
    state.pullNow = 0;
}
export function stepFishing(state, dtMs, holding) {
    state.events.length = 0;
    state.holding = holding;
    if (state.phase === 'over') return;
    const dt = dtMs / 1000;
    state.t += dtMs;
    state.timeLeft = Math.max(0, state.timeLeft - dtMs);
    if (state.timeLeft <= 0) {
        state.phase = 'over';
        return;
    }
    for(let i = state.floats.length - 1; i >= 0; i -= 1){
        const fl = state.floats[i];
        fl.y -= 30 * dt;
        fl.life -= dtMs;
        if (fl.life <= 0) state.floats.splice(i, 1);
    }
    if (state.phase === 'idle') {
        state.waitMs -= dtMs;
        if (state.waitMs <= 0) {
            state.fish = rollFish(state.rng);
            state.phase = 'bite';
            state.biteMs = BITE_MS;
            state.events.push({
                type: 'bite',
                x: BOBBER_X
            });
        }
        return;
    }
    if (state.phase === 'bite') {
        state.biteMs -= dtMs;
        if (holding) {
            state.phase = 'fight';
            state.fightT = 0;
            state.distance = DIST_START;
            state.tension = 20;
            state.events.push({
                type: 'hook',
                x: BOBBER_X
            });
            return;
        }
        if (state.biteMs <= 0) {
            state.floats.push({
                x: BOBBER_X,
                y: WATER_Y + 26,
                text: '没咬住…',
                life: FLOAT_MS
            });
            toIdle(state);
        }
        return;
    }
    const fish = state.fish;
    if (fish === null) {
        toIdle(state);
        return;
    }
    state.fightT += dtMs;
    const pull = pullOf(fish, state.fightT);
    state.pullNow = pull;
    if (holding) {
        state.tension += Math.max(HOLD_MIN_GAIN, pull - REEL_EASE) * TENSION_GAIN * dt;
        state.distance -= REEL_SPEED * dt;
        fish.stamina = Math.max(0, fish.stamina - (9 + pull * 0.16) * dt);
    } else {
        state.tension -= TENSION_FALL * dt;
        state.distance += escapeSpeed(fish, pull) * dt;
        fish.stamina = Math.max(0, fish.stamina - 2.5 * dt);
    }
    state.tension = Math.max(0, Math.min(TENSION_MAX, state.tension));
    if (state.tension >= TENSION_MAX) {
        state.breaks += 1;
        const name = FISH_KINDS[fish.kind % FISH_KINDS.length].name;
        state.floats.push({
            x: BOBBER_X + 40,
            y: WATER_Y - 26,
            text: '断线！' + name + '跑了',
            life: FLOAT_MS
        });
        state.events.push({
            type: 'break',
            x: BOBBER_X
        });
        if (state.breaks >= MAX_BREAKS) {
            state.phase = 'over';
            state.fish = null;
            return;
        }
        toIdle(state);
        return;
    }
    if (state.distance <= 0) {
        const pts = catchPoints(fish);
        state.score += pts;
        state.catches += 1;
        const name = FISH_KINDS[fish.kind % FISH_KINDS.length].name;
        state.floats.push({
            x: BOBBER_X + 60,
            y: WATER_Y - 30,
            text: name + ' ' + fish.weight.toFixed(1) + 'kg +' + pts,
            life: FLOAT_MS
        });
        state.events.push({
            type: 'catch',
            x: BOBBER_X,
            y: WATER_Y,
            kind: fish.kind,
            weight: fish.weight,
            points: pts
        });
        toIdle(state);
        return;
    }
    if (state.distance > DIST_ESCAPE) {
        const name = FISH_KINDS[fish.kind % FISH_KINDS.length].name;
        state.floats.push({
            x: BOBBER_X,
            y: WATER_Y + 26,
            text: name + '脱钩跑了…',
            life: FLOAT_MS
        });
        state.events.push({
            type: 'escape',
            x: BOBBER_X
        });
        toIdle(state);
    }
}
export function depthOf(state) {
    if (state.phase !== 'fight' || state.fish === null) return 1;
    return Math.max(0, Math.min(1, state.distance / DIST_ESCAPE));
}
