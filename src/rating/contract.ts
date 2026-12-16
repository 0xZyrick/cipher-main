// Contract-ready settlement. The rating a match produces is a plain integer update, so it can be written on
// Starknet exactly as the browser computed it. See docs/RATING_CONTRACT.md for the contract side.
import { K_FACTOR, START_RATING, applyResult, type Result } from "./elo.ts";

/** What the match server would sign and what `settle_rating` would take. All values are integers. */
export interface RatingSettlement {
  matchId: string; // the same id as the on-chain match
  player: string; // account address
  opponent: string; // bot id for bot matches, address for human matches
  opponentRating: number;
  result: Result;
  before: number;
  after: number;
  delta: number;
  season: number;
}
const RESULT_CODE: Record<Result, number> = { loss: 0, draw: 1, win: 2 };

export function buildSettlement(s: Omit<RatingSettlement, "after" | "delta">): RatingSettlement {
  const { after, delta } = applyResult(s.before, s.opponentRating, s.result);
  return { ...s, after, delta };
}

/** Flat felt-array calldata: [matchId, player, opponentRating, result, before, after, season]. */
export function settlementCalldata(s: RatingSettlement, feltOf: (x: string) => string): string[] {
  return [feltOf(s.matchId), s.player, String(s.opponentRating), String(RESULT_CODE[s.result]), String(s.before), String(s.after), String(s.season)];
}

/** Contract-side check: the claimed `after` must equal what the integer rule gives for `before`. */
export function settlementIsValid(s: RatingSettlement): boolean {
  const { after, delta } = applyResult(s.before, s.opponentRating, s.result);
  return s.after === after && s.delta === delta && s.before >= 0 && (s.before !== START_RATING || K_FACTOR === 32);
}
