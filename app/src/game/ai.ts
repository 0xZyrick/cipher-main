// Enemy AI — acts only on information it has actually seen (engine truth).
// Named profiles (Fortress, Blitz, Shadow) are data-driven weight sets on the same brain.
import { BOARD_W } from "./ranks.ts";
import { RANK_VALUE } from "./ranks.ts";
import { legalMoves } from "./board.ts";
import { nextFloat } from "./rng.ts";
import type { BattleState, ProfileId } from "./types.ts";

export interface ProfileWeights {
  jitter: number; // randomness per candidate move
  advance: number; // pull toward your lines
  knownGood: number; // attacking a seen piece it beats
  knownBad: number; // attacking a seen piece it loses to
  scoutProbe: number; // scouts like probing unseen tiles
  caution: number; // penalty for high-value pieces attacking the unknown
  unknown: number; // baseline appetite for unseen contacts
}

export const PROFILES: Record<ProfileId, ProfileWeights> = {
  // the prototype's exact scoring weights, kept as the default "garrison" profile
  garrison: { jitter: 3, advance: 1.5, knownGood: 20, knownBad: 20, scoutProbe: 6, caution: 5, unknown: 2 },
  fortress: { jitter: 1, advance: 0.8, knownGood: 20, knownBad: 24, scoutProbe: 4, caution: 9, unknown: 1 },
  blitz: { jitter: 2, advance: 2.4, knownGood: 22, knownBad: 14, scoutProbe: 8, caution: 2, unknown: 2.5 },
  shadow: { jitter: 2, advance: 1.2, knownGood: 20, knownBad: 18, scoutProbe: 7, caution: 3, unknown: 4 },
};

const row = (i: number) => Math.floor(i / BOARD_W);

/** Picks the enemy move: highest-scoring candidate, seen info only. */
export function think(s: BattleState): [number, number] | null {
  const P = PROFILES[s.profile];
  let best: [number, number] | null = null;
  let score = -Infinity;
  s.board.forEach((p, i) => {
    if (!p || p.side !== 0) return;
    for (const n of legalMoves(s, i)) {
      const q = s.board[n];
      let sc = nextFloat(s) * P.jitter + (row(n) - row(i)) * P.advance;
      if (q) {
        if (q.seen) {
          const wins =
            q.t === "flag" ||
            (q.t === "bomb" ? p.t === "miner" : p.t === "spy" && (q.t === "marshal" || q.t === "general")) ||
            RANK_VALUE[p.t] > RANK_VALUE[q.t];
          sc += wins ? P.knownGood : -P.knownBad;
        } else {
          sc += p.t === "scout" ? P.scoutProbe : p.t === "marshal" || p.t === "spy" ? -P.caution : P.unknown;
        }
      }
      if (sc > score) {
        score = sc;
        best = [i, n];
      }
    }
  });
  return best;
}
