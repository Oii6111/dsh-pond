// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/gomoku/logic.ts
export const SIZE = 15;
export function createGomokuState() {
    const board = Array.from({
        length: SIZE
    }, ()=>Array(SIZE).fill(0));
    return {
        board,
        turn: 1,
        winner: 0,
        over: false
    };
}
const DIRS = [
    [
        0,
        1
    ],
    [
        1,
        0
    ],
    [
        1,
        1
    ],
    [
        1,
        -1
    ]
];
function lineLength(board, r, c, dr, dc, stone) {
    let count = 1;
    for (const sign of [
        -1,
        1
    ]){
        let nr = r + dr * sign;
        let nc = c + dc * sign;
        while(nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === stone){
            count += 1;
            nr += dr * sign;
            nc += dc * sign;
        }
    }
    return count;
}
export function checkWin(board, r, c) {
    const stone = board[r][c];
    if (stone === 0) return false;
    for (const [dr, dc] of DIRS){
        if (lineLength(board, r, c, dr, dc, stone) >= 5) return true;
    }
    return false;
}
export function place(state, r, c) {
    if (state.over || state.board[r][c] !== 0) return false;
    state.board[r][c] = state.turn;
    if (checkWin(state.board, r, c)) {
        state.winner = state.turn;
        state.over = true;
        return true;
    }
    if (state.board.flat().every((v)=>v !== 0)) {
        state.winner = 0;
        state.over = true;
        return true;
    }
    state.turn = state.turn === 1 ? 2 : 1;
    return true;
}
function scoreMove(board, r, c, stone) {
    let total = 0;
    for (const [dr, dc] of DIRS){
        let count = 1;
        let open = 0;
        for (const sign of [
            -1,
            1
        ]){
            let nr = r + dr * sign;
            let nc = c + dc * sign;
            while(nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === stone){
                count += 1;
                nr += dr * sign;
                nc += dc * sign;
            }
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0) open += 1;
        }
        const live = open >= 2 ? 2 : open === 1 ? 1 : 0;
        total += count * count * (live + 1);
    }
    return total;
}
export function chooseAiMove(state) {
    const empties = [];
    for(let r = 0; r < SIZE; r += 1){
        for(let c = 0; c < SIZE; c += 1){
            if (state.board[r][c] === 0) empties.push({
                r,
                c
            });
        }
    }
    if (empties.length === 0) return null;
    for (const m of empties){
        state.board[m.r][m.c] = 2;
        if (checkWin(state.board, m.r, m.c)) {
            state.board[m.r][m.c] = 0;
            return m;
        }
        state.board[m.r][m.c] = 0;
    }
    for (const m of empties){
        state.board[m.r][m.c] = 1;
        if (checkWin(state.board, m.r, m.c)) {
            state.board[m.r][m.c] = 0;
            return m;
        }
        state.board[m.r][m.c] = 0;
    }
    let best = null;
    let bestScore = -1;
    for (const m of empties){
        let near = false;
        for(let dr = -2; dr <= 2 && !near; dr += 1){
            for(let dc = -2; dc <= 2; dc += 1){
                const nr = m.r + dr;
                const nc = m.c + dc;
                if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && state.board[nr][nc] !== 0) {
                    near = true;
                    break;
                }
            }
        }
        if (!near) continue;
        const attack = scoreMove(state.board, m.r, m.c, 2);
        const defense = scoreMove(state.board, m.r, m.c, 1);
        const score = attack * 1.1 + defense;
        if (score > bestScore) {
            bestScore = score;
            best = m;
        }
    }
    return best ?? empties[Math.floor(empties.length / 2)];
}
