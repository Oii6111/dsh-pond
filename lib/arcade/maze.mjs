// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/maze/logic.ts
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
const ALL_WALLS = N | E | S | W;
const DIRS = [
    {
        dx: 0,
        dy: -1,
        bit: N,
        opp: S
    },
    {
        dx: 1,
        dy: 0,
        bit: E,
        opp: W
    },
    {
        dx: 0,
        dy: 1,
        bit: S,
        opp: N
    },
    {
        dx: -1,
        dy: 0,
        bit: W,
        opp: E
    }
];
function rng(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function generateMaze(seed, w, h) {
    const walls = new Uint8Array(w * h);
    const rand = rng(seed);
    const visited = new Uint8Array(w * h);
    const stack = [
        0
    ];
    visited[0] = 1;
    while(stack.length > 0){
        const cur = stack[stack.length - 1];
        const cx = cur % w;
        const cy = cur / w | 0;
        const options = [];
        for(let d = 0; d < 4; d += 1){
            const { dx, dy } = DIRS[d];
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            if (visited[ny * w + nx] === 1) continue;
            options.push(d);
        }
        if (options.length === 0) {
            stack.pop();
            continue;
        }
        const d = options[Math.floor(rand() * options.length)];
        const { dx, dy, bit, opp } = DIRS[d];
        const next = (cy + dy) * w + (cx + dx);
        walls[cur] = walls[cur] | bit;
        walls[next] = walls[next] | opp;
        visited[next] = 1;
        stack.push(next);
    }
    return {
        w,
        h,
        walls
    };
}
export function canMove(maze, x, y, dir) {
    const dirIndex = {
        up: 0,
        right: 1,
        down: 2,
        left: 3
    }[dir];
    const { dx, dy, bit } = DIRS[dirIndex];
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) return false;
    return (maze.walls[y * maze.w + x] & bit) !== 0;
}
export function bfsDistance(maze, from, to) {
    const { w, h } = maze;
    if (from.x < 0 || from.y < 0 || from.x >= w || from.y >= h) return -1;
    if (to.x < 0 || to.y < 0 || to.x >= w || to.y >= h) return -1;
    const dist = new Int32Array(w * h).fill(-1);
    const queue = [
        from.y * w + from.x
    ];
    dist[queue[0]] = 0;
    for(let head = 0; head < queue.length; head += 1){
        const cur = queue[head];
        if (cur === to.y * w + to.x) return dist[cur];
        const cx = cur % w;
        const cy = cur / w | 0;
        const mask = maze.walls[cur];
        for(let d = 0; d < 4; d += 1){
            const { dx, dy, bit } = DIRS[d];
            if ((mask & bit) === 0) continue;
            const next = (cy + dy) * w + (cx + dx);
            if (dist[next] !== -1) continue;
            dist[next] = dist[cur] + 1;
            queue.push(next);
        }
    }
    return dist[to.y * w + to.x];
}
export function solveLength(maze) {
    return bfsDistance(maze, {
        x: 0,
        y: 0
    }, {
        x: maze.w - 1,
        y: maze.h - 1
    });
}
