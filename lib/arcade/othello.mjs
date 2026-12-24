// Copyright (c) 2026, lhh010. BSD-3-Clause, see LICENSE. Transpiled from
// https://github.com/lhh010/dsh-minigames/blob/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/othello/logic.ts
export const SIZE = 8;
const DIRS = [
    [
        -1,
        -1
    ],
    [
        -1,
        0
    ],
    [
        -1,
        1
    ],
    [
        0,
        -1
    ],
    [
        0,
        1
    ],
    [
        1,
        -1
    ],
    [
        1,
        0
    ],
    [
        1,
        1
    ]
];
const CORNERS = [
    [
        0,
        0
    ],
    [
        0,
        7
    ],
    [
        7,
        0
    ],
    [
        7,
        7
    ]
];
function other(player) {
    return player === 1 ? 2 : 1;
}
function inBounds(r, c) {
    return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}
export function createOthelloState() {
    const board = Array.from({
        length: SIZE
    }, ()=>Array(SIZE).fill(0));
    board[3][3] = 1;
    board[4][4] = 1;
    board[3][4] = 2;
    board[4][3] = 2;
    return {
        board,
        turn: 1,
        winner: 0,
        over: false,
        passes: 0
    };
}
export function flipsAt(board, r, c, player) {
    if (!inBounds(r, c) || board[r][c] !== 0) return [];
    const out = [];
    for (const [dr, dc] of DIRS){
        const line = [];
        let nr = r + dr;
        let nc = c + dc;
        while(inBounds(nr, nc) && board[nr][nc] === other(player)){
            line.push([
                nr,
                nc
            ]);
            nr += dr;
            nc += dc;
        }
        if (line.length > 0 && inBounds(nr, nc) && board[nr][nc] === player) {
            out.push(...line);
        }
    }
    return out;
}
export function legalMoves(state, player) {
    const out = [];
    for(let r = 0; r < SIZE; r += 1){
        for(let c = 0; c < SIZE; c += 1){
            if (flipsAt(state.board, r, c, player).length > 0) out.push({
                r,
                c
            });
        }
    }
    return out;
}
function resolve(state) {
    while(state.passes < 2 && !state.over){
        if (legalMoves(state, state.turn).length > 0) return;
        state.passes += 1;
        state.turn = other(state.turn);
    }
    let black = 0;
    let white = 0;
    for (const row of state.board){
        for (const cell of row){
            if (cell === 1) black += 1;
            else if (cell === 2) white += 1;
        }
    }
    state.over = true;
    state.winner = black > white ? 1 : white > black ? 2 : 0;
}
export function place(state, r, c) {
    if (state.over) return false;
    const flips = flipsAt(state.board, r, c, state.turn);
    if (flips.length === 0) return false;
    state.board[r][c] = state.turn;
    for (const [fr, fc] of flips)state.board[fr][fc] = state.turn;
    state.passes = 0;
    state.turn = other(state.turn);
    resolve(state);
    return true;
}
export function passTurn(state) {
    if (state.over) return;
    state.passes += 1;
    state.turn = other(state.turn);
    resolve(state);
}
function scoreMove(board, r, c, player) {
    const flips = flipsAt(board, r, c, player);
    let score = flips.length;
    if ((r === 0 || r === 7) && (c === 0 || c === 7)) return 40 + score;
    for (const [cr, cc] of CORNERS){
        if (Math.abs(r - cr) <= 1 && Math.abs(c - cc) <= 1) {
            score -= 15;
            break;
        }
    }
    if (r === 0 || r === 7 || c === 0 || c === 7) score += 8;
    const dist = Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5));
    score += Math.max(0, 4 - dist) * 2;
    return score;
}
export function chooseAiMove(state) {
    const moves = legalMoves(state, state.turn);
    if (moves.length === 0) return null;
    let best = moves[0];
    let bestScore = -Infinity;
    for (const move of moves){
        const score = scoreMove(state.board, move.r, move.c, state.turn);
        if (score > bestScore) {
            bestScore = score;
            best = move;
        }
    }
    return best;
}
