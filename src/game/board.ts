// Movement rules — ported from the prototype's verified moves() function.
import { BOARD_W, MOBILE_RANKS } from "./ranks.ts";
import type { BattleState } from "./types.ts";

export const BOARD_H = 6;

// Two 1x1 lakes: column C row 3 (tile 18) and column F row 4 (tile 29). A 180-degree mirror pair either side of the centre.
export const LAKES = [18, 29];
export const HAZARDS0 = LAKES; // blocked tiles
export const TOWER = [19, 20, 27, 28]; // King of the Hill: the 2x2 centre
export const EXT_BAND = [17, 19, 20, 21, 22]; // extraction line (tile 18 is a lake)
export const HOME_START = 32; // your deploy zone is tiles 32-47
export const HOME_BACK = 40; // your back row is tiles 40-47
export const KOH_TARGET = 5;
export const DEPOTS_TARGET = 2;
export const ORDER_COST = { intel: 2, smoke: 3, drop: 4 } as const;
export const AIRDROP_MAX_RANK = ["spy", "scout", "miner"] as const;

export function inBounds(i: number): boolean {
  const x = i % BOARD_W;
  const y = Math.floor(i / BOARD_W);
  return x >= 0 && x < BOARD_W && y >= 0 && y < BOARD_H;
}

/**
 * All legal destination tiles for the piece at index i.
 * One step orthogonal for every mobile rank; Scouts slide in straight lines
 * (diagonals once they carry 2+ chevrons) and are grounded while it rains.
 */
export function legalMoves(s: BattleState, i: number): number[] {
  const p = s.board[i];
  const out: number[] = [];
  if (!p || p.depot || !MOBILE_RANKS.includes(p.t)) return out;
  const dirs: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    ...(p.t === "scout" && p.k >= 2 ? [[[1, 1], [-1, 1], [1, -1], [-1, -1]] as [number, number][]][0] : []),
  ];
  for (const [dx, dy] of dirs) {
    let x = i % BOARD_W;
    let y = Math.floor(i / BOARD_W);
    do {
      x += dx;
      y += dy;
      if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) break;
      const n = y * BOARD_W + x;
      if (s.hazards.includes(n)) break;
      if (s.smoke && s.smoke.i === n) break;
      const q = s.board[n];
      if (q) {
        if (q.side !== p.side) out.push(n);
        break;
      }
      out.push(n);
    } while (p.t === "scout" && !s.rain);
  }
  return out;
}

/** A side can act if at least one of its pieces has a legal move. */
export function canAct(s: BattleState, side: 0 | 1): boolean {
  return s.board.some((p, i) => p && p.side === side && legalMoves(s, i).length > 0);
}
