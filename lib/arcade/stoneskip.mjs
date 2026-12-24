// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/stoneskip/engine.ts
export const VIEW_W = 640;
export const VIEW_H = 400;
export const RIVER_LEN = 2600;
export const LEVEL_COUNT = 5;
export const WATER_Y = 300;
export const THROW_X = 70;
export const THROW_Y = 270;
export const ANGLE_MIN = 5 * Math.PI / 180;
export const ANGLE_MAX = 40 * Math.PI / 180;
export const SPEED_MIN = 380;
export const SPEED_MAX = 620;
export const GRAVITY = 520;
export const BOUNCE_KEEP = 0.72;
export const BOUNCE_MAX_ANGLE = 22 * Math.PI / 180;
export const BOUNCE_MIN_SPEED = 120;
export const STONE_R = 5;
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
export function readPhase(s) {
    return s.phase;
}
export function throwsFor(level) {
    return 5;
}
export function targetFor(level) {
    return [
        15,
        18,
        18,
        17,
        17
    ][level] ?? 17;
}
export function timeLimitFor(level) {
    return 70 - 5 * level;
}
export function windMaxFor(level) {
    return 30 + 25 * level;
}
export function bounceKeepFor(level) {
    return 0.74 - 0.012 * level;
}
export function createState(rng, level = 0) {
    return {
        rng,
        power: 0,
        charging: false,
        angle: 18 * Math.PI / 180,
        stone: null,
        bounces: 0,
        dist: 0,
        wind: 0,
        windT: 6,
        throws: throwsFor(level),
        target: targetFor(level),
        score: 0,
        total: 0,
        level,
        phase: 'playing',
        over: false,
        time: 0,
        limit: timeLimitFor(level),
        lastResult: '',
        resultT: 0,
        notice: '',
        noticeTimer: 0,
        banner: '第 ' + (level + 1) + ' 关',
        bannerTimer: 2
    };
}
export function setCharge(s, on) {
    if (s.phase !== 'playing') return 'none';
    if (on) {
        if (s.charging || s.stone !== null) return 'none';
        s.charging = true;
        s.power = 0;
        return 'start';
    }
    if (!s.charging) return 'none';
    s.charging = false;
    const speed = SPEED_MIN + (SPEED_MAX - SPEED_MIN) * s.power;
    s.stone = {
        x: THROW_X,
        y: THROW_Y,
        vx: Math.cos(s.angle) * speed,
        vy: -Math.sin(s.angle) * speed
    };
    s.bounces = 0;
    s.dist = 0;
    s.throws -= 1;
    return 'throw';
}
export function setAngle(s, rad) {
    s.angle = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, rad));
}
export function aimAt(s, x, y) {
    const dx = x - THROW_X;
    const dy = THROW_Y - y;
    if (dx <= 0) {
        s.angle = dy > 0 ? ANGLE_MAX : ANGLE_MIN;
        return;
    }
    setAngle(s, Math.atan2(dy, dx));
}
export function powerAt(t) {
    return 0.5 - 0.5 * Math.cos(t * 4);
}
export function step(s, dt) {
    if (s.phase !== 'playing') return;
    s.time += dt;
    if (s.noticeTimer > 0) s.noticeTimer = Math.max(0, s.noticeTimer - dt);
    if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - dt);
    if (s.resultT > 0) s.resultT = Math.max(0, s.resultT - dt);
    if (s.charging) s.power = powerAt(s.time);
    if (s.stone === null && !s.charging) {
        s.windT -= dt;
        if (s.windT <= 0) {
            const w = (s.rng() * 2 - 1) * windMaxFor(s.level);
            s.wind = w;
            s.windT = 9;
            s.notice = w === 0 ? '风停了' : w > 0 ? '顺风 ' + Math.round(w) : '逆风 ' + Math.round(-w);
            s.noticeTimer = 3;
        }
    }
    const st = s.stone;
    if (st !== null) {
        st.vx += s.wind * dt;
        st.vy += GRAVITY * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        if (st.x > s.dist) s.dist = st.x;
        if (st.y >= WATER_Y && st.vy > 0) {
            const speed = Math.hypot(st.vx, st.vy);
            const incidence = Math.atan2(st.vy, Math.abs(st.vx));
            const keep = bounceKeepFor(s.level);
            if (incidence <= BOUNCE_MAX_ANGLE && speed * keep >= BOUNCE_MIN_SPEED) {
                st.y = WATER_Y;
                st.vx *= keep;
                st.vy = -Math.abs(st.vy) * keep * 0.9;
                s.bounces += 1;
            } else {
                settle(s);
            }
        }
        if (st.x > RIVER_LEN) settle(s);
        return;
    }
    if (s.time >= s.limit) {
        s.phase = 'over';
        s.over = true;
    }
}
function settle(s) {
    const st = s.stone;
    s.stone = null;
    if (st === null) return;
    const farBonus = Math.floor(Math.max(0, s.dist - 400) / 400);
    const pts = s.bounces === 0 ? 0 : s.bounces + farBonus;
    s.score += pts;
    s.total += pts;
    s.lastResult = s.bounces === 0 ? '沉了… 0 分' : s.bounces + ' 跳 +' + pts + ' 分';
    s.resultT = 2;
    if (s.score >= s.target) {
        const bonus = s.throws * 2 + Math.round(Math.max(0, s.limit - s.time));
        s.total += bonus;
        s.lastResult = '达标!+' + pts + ' 分,奖励 +' + bonus;
        if (s.level >= LEVEL_COUNT - 1) {
            s.phase = 'win';
            s.over = true;
            return;
        }
        const next = createState(s.rng, s.level + 1);
        next.total = s.total;
        Object.assign(s, next);
        return;
    }
    if (s.throws <= 0) {
        s.phase = 'over';
        s.over = true;
    }
}
