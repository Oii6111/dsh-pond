// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/bowling/logic.ts
export const LANE_W = 200;
export const LANE_H = 640;
export const BALL_RADIUS = 13;
export const FOUL_Y = LANE_H - 32;
export const PIN_R = 7;
export const BALL_MASS = 1;
export const PIN_MASS = 0.25;
export const BALL_PIN_E = 0.75;
export const PIN_PIN_E = 0.8;
export const BALL_FRICTION_K = 0.35;
export const PIN_FRICTION_K = 3.2;
export const STOP_SPEED = 6;
export const MAX_SUBSTEP_DT = 1 / 240;
export const MAX_THROW_SPEED = 400;
export const MIN_THROW_POWER = 0.2;
export const MAX_AIM = 25 * Math.PI / 180;
export const HOOK_ACCEL = 40;
export const HOOK_Y = LANE_H / 3;
export const KNOCK_SPEED = 40;
export const KNOCK_DISP = 4;
export const PIN_GAP = 30;
export const HEAD_PIN_Y = 110;
export const DECK_TOP = 20;
export const FRAMES_PER_LEVEL = 5;
export const LEVEL_THRESHOLDS = [
    60,
    80,
    100,
    120,
    150
];
export const RACK_JITTER = 0.04;
export const KICKBACK_E = 0.35;
export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function scoreGame(rolls, frames = 10) {
    let i = 0;
    let total = 0;
    for(let f = 0; f < frames; f += 1){
        const last = f === frames - 1;
        const r0 = rolls[i] ?? 0;
        const r1 = rolls[i + 1] ?? 0;
        const r2 = rolls[i + 2] ?? 0;
        if (last) {
            if (r0 === 10 || r0 + r1 === 10) total += r0 + r1 + r2;
            else total += r0 + r1;
        } else if (r0 === 10) {
            total += 10 + r1 + r2;
            i += 1;
        } else if (r0 + r1 === 10) {
            total += 10 + r2;
            i += 2;
        } else {
            total += r0 + r1;
            i += 2;
        }
    }
    return total;
}
export function levelThreshold(level) {
    return LEVEL_THRESHOLDS[(level - 1) % LEVEL_THRESHOLDS.length];
}
function levelSeed(level, seed) {
    return (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0 || 1;
}
export function rackPins(seed) {
    const rng = mulberry32(seed);
    const rowGap = PIN_GAP * Math.sqrt(3) / 2;
    const pins = [];
    let id = 0;
    for(let row = 0; row < 4; row += 1){
        for(let col = 0; col <= row; col += 1){
            const j = ()=>(rng() * 2 - 1) * RACK_JITTER * PIN_R;
            const x = LANE_W / 2 + (col - row / 2) * PIN_GAP + j();
            const y = HEAD_PIN_Y - row * rowGap + j();
            pins.push({
                id: id += 1,
                x,
                y,
                vx: 0,
                vy: 0,
                spotX: LANE_W / 2 + (col - row / 2) * PIN_GAP,
                spotY: HEAD_PIN_Y - row * rowGap,
                knocked: false,
                swept: false,
                atRest: true
            });
        }
    }
    return pins;
}
function freshBall() {
    return {
        x: LANE_W / 2,
        y: FOUL_Y - BALL_RADIUS - 4,
        vx: 0,
        vy: 0,
        gutter: false,
        live: true,
        atRest: true
    };
}
export function createLevel(level, seed) {
    return {
        phase: 'aiming',
        level,
        rolls: [],
        frame: 0,
        frameRolls: [],
        rollKnocked: 0,
        pins: rackPins(levelSeed(level, seed)),
        ball: freshBall(),
        aimAngle: 0,
        power: 0,
        spin: 0,
        msg: `第 ${level} 关 · 5 局 ${levelThreshold(level)} 分过关`,
        msgTimer: 2.5,
        events: [],
        rng: mulberry32((seed >>> 0 || 1) ^ Math.imul(level, 0x85ebca6b)),
        seed,
        pausedFrom: null
    };
}
export function resolveCircleCollision(a, b, ra, rb, ma, mb, e) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minD = ra + rb;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD || d2 === 0) return false;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const van = a.vx * nx + a.vy * ny;
    const vbn = b.vx * nx + b.vy * ny;
    if (van - vbn <= 0) return false;
    const j = (1 + e) * (van - vbn) / (1 / ma + 1 / mb);
    a.vx -= j / ma * nx;
    a.vy -= j / ma * ny;
    b.vx += j / mb * nx;
    b.vy += j / mb * ny;
    const overlap = minD - d;
    const share = overlap / (1 / ma + 1 / mb);
    a.x -= nx * share / ma;
    a.y -= ny * share / ma;
    b.x += nx * share / mb;
    b.y += ny * share / mb;
    return true;
}
function checkKnock(state, pin) {
    if (pin.knocked) return;
    const speed = Math.hypot(pin.vx, pin.vy);
    const disp = Math.hypot(pin.x - pin.spotX, pin.y - pin.spotY);
    if (speed > KNOCK_SPEED || disp > KNOCK_DISP) {
        pin.knocked = true;
        state.rollKnocked += 1;
        state.events.push({
            kind: 'pin',
            x: pin.x,
            y: pin.y
        });
    }
}
function applyPinWalls(pin) {
    const e = KICKBACK_E;
    if (pin.x - PIN_R < 0 && pin.vx < 0) {
        pin.x = PIN_R;
        pin.vx = -pin.vx * e;
    }
    if (pin.x + PIN_R > LANE_W && pin.vx > 0) {
        pin.x = LANE_W - PIN_R;
        pin.vx = -pin.vx * e;
    }
    if (pin.y - PIN_R < 0 && pin.vy < 0) {
        pin.y = PIN_R;
        pin.vy = -pin.vy * e;
    }
}
function checkGutter(ball) {
    if (ball.gutter || !ball.live) return;
    if (ball.x < BALL_RADIUS || ball.x > LANE_W - BALL_RADIUS) {
        ball.gutter = true;
        ball.vx = 0;
        ball.x = Math.min(Math.max(ball.x, BALL_RADIUS / 2), LANE_W - BALL_RADIUS / 2);
    }
}
export function step(state, dt) {
    state.events = [];
    if (state.phase !== 'rolling') return;
    if (state.msgTimer > 0) state.msgTimer = Math.max(0, state.msgTimer - dt);
    const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP_DT));
    const h = dt / n;
    const ballDamp = Math.exp(-BALL_FRICTION_K * h);
    const pinDamp = Math.exp(-PIN_FRICTION_K * h);
    for(let s = 0; s < n; s += 1){
        const ball = state.ball;
        if (ball.live) {
            ball.x += ball.vx * h;
            ball.y += ball.vy * h;
            checkGutter(ball);
            if (!ball.gutter && ball.y < HOOK_Y) ball.vx += state.spin * HOOK_ACCEL * h;
            ball.vx *= ballDamp;
            ball.vy *= ballDamp;
            if (Math.hypot(ball.vx, ball.vy) < STOP_SPEED) {
                ball.vx = 0;
                ball.vy = 0;
                ball.atRest = true;
            } else ball.atRest = false;
            if (ball.y < -BALL_RADIUS) ball.live = false;
        }
        for (const pin of state.pins){
            if (pin.swept) continue;
            pin.x += pin.vx * h;
            pin.y += pin.vy * h;
            applyPinWalls(pin);
            pin.vx *= pinDamp;
            pin.vy *= pinDamp;
            if (Math.hypot(pin.vx, pin.vy) < STOP_SPEED) {
                pin.vx = 0;
                pin.vy = 0;
                pin.atRest = true;
            } else pin.atRest = false;
            checkKnock(state, pin);
        }
        if (state.ball.live && !state.ball.gutter) {
            for (const pin of state.pins){
                if (pin.swept) continue;
                resolveCircleCollision(state.ball, pin, BALL_RADIUS, PIN_R, BALL_MASS, PIN_MASS, BALL_PIN_E);
            }
        }
        for(let i = 0; i < state.pins.length; i += 1){
            const a = state.pins[i];
            if (a.swept) continue;
            for(let k = i + 1; k < state.pins.length; k += 1){
                const b = state.pins[k];
                if (!b.swept) resolveCircleCollision(a, b, PIN_R, PIN_R, PIN_MASS, PIN_MASS, PIN_PIN_E);
            }
        }
        if (state.ball.y < DECK_TOP) {
            for (const pin of state.pins){
                if (pin.knocked && !pin.swept) {
                    pin.swept = true;
                    pin.vx = 0;
                    pin.vy = 0;
                }
            }
        }
    }
    const settled = !state.ball.live || state.ball.atRest || state.ball.gutter;
    if (settled && state.pins.every((p)=>p.swept || p.atRest)) finishRoll(state);
}
function respotStanding(pins) {
    for (const pin of pins){
        if (pin.knocked) {
            pin.swept = true;
            continue;
        }
        pin.x = pin.spotX;
        pin.y = pin.spotY;
        pin.vx = 0;
        pin.vy = 0;
        pin.atRest = true;
    }
}
function rerack(state) {
    const seed = Math.floor(state.rng() * 0xffffffff) >>> 0;
    state.pins = rackPins(seed || 1);
}
export function finishRoll(state) {
    const count = state.rollKnocked;
    state.rolls.push(count);
    state.frameRolls.push(count);
    const fr = state.frameRolls;
    const last = state.frame === FRAMES_PER_LEVEL - 1;
    const strike = fr.length === 1 && fr[0] === 10;
    const spare = fr.length === 2 && fr[0] + fr[1] === 10;
    if (state.ball.gutter) state.events.push({
        kind: 'gutter'
    });
    if (strike) state.events.push({
        kind: 'strike'
    });
    else if (spare) state.events.push({
        kind: 'spare'
    });
    let frameOver;
    if (last) {
        frameOver = fr.length === 3 || fr.length === 2 && fr[0] + fr[1] < 10;
    } else {
        frameOver = strike || fr.length === 2;
    }
    if (frameOver) {
        state.frame += 1;
        state.frameRolls = [];
    }
    const standing = state.pins.filter((p)=>!p.knocked).length;
    if (frameOver || standing === 0) rerack(state);
    else respotStanding(state.pins);
    state.rollKnocked = 0;
    state.ball = freshBall();
    state.power = 0;
    state.spin = 0;
    if (state.frame >= FRAMES_PER_LEVEL) {
        const score = scoreGame(state.rolls, FRAMES_PER_LEVEL);
        if (score >= levelThreshold(state.level)) {
            state.phase = 'levelWon';
            state.msg = `过关！本局 ${score} 分`;
            state.msgTimer = 3;
            state.events.push({
                kind: 'levelWon',
                score
            });
        } else {
            state.phase = 'gameOver';
            state.msg = `${score} 分 · 未达 ${levelThreshold(state.level)} 分`;
            state.msgTimer = 3;
            state.events.push({
                kind: 'gameOver',
                score
            });
        }
        return;
    }
    state.phase = 'aiming';
}
export function throwBall(state) {
    if (state.phase !== 'aiming') return false;
    const p = Math.min(1, Math.max(MIN_THROW_POWER, state.power));
    const v = p * MAX_THROW_SPEED;
    const a = Math.min(MAX_AIM, Math.max(-MAX_AIM, state.aimAngle));
    state.ball = {
        x: LANE_W / 2,
        y: FOUL_Y - BALL_RADIUS - 4,
        vx: Math.sin(a) * v,
        vy: -Math.cos(a) * v,
        gutter: false,
        live: true,
        atRest: false
    };
    state.aimAngle = a;
    state.power = p;
    state.phase = 'rolling';
    state.rollKnocked = 0;
    state.msgTimer = 0;
    return true;
}
export function currentScore(state) {
    return scoreGame(state.rolls, FRAMES_PER_LEVEL);
}
export function restartLevel(state) {
    Object.assign(state, createLevel(state.level, state.seed));
}
export function nextLevel(state) {
    Object.assign(state, createLevel(state.level + 1, state.seed));
}
export function togglePause(state) {
    if (state.phase === 'paused') {
        state.phase = state.pausedFrom ?? 'aiming';
        state.pausedFrom = null;
    } else if (state.phase === 'aiming' || state.phase === 'rolling') {
        state.pausedFrom = state.phase;
        state.phase = 'paused';
    }
}
