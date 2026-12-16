// Cipher rating engine. One Elo rating, one military rank ladder, one leaderboard.
// Integer-only on purpose: the exact same arithmetic (and table) can run in Cairo, so the browser, the match
// server and the contract always agree to the point.
export const START_RATING = 1000;
export const K_FACTOR = 32;
export const CURRENT_SEASON = "S01";
export const SEASON_LABEL = "SEASON 01";

export type Result = "win" | "draw" | "loss";

/** Expected score in basis points (10000 = certain win) for a rating gap of 0, 20, ... 820. 10000/(1+10^(-d/400)). */
export const EXPECTED_BP_TABLE = [
  5000, 5288, 5573, 5855, 6131, 6401, 6661, 6912, 7153, 7381, 7597, 7801, 7992, 8171, 8337, 8490, 8632, 8762, 8882,
  8991, 9091, 9182, 9264, 9339, 9406, 9468, 9523, 9572, 9617, 9657, 9693, 9726, 9755, 9781, 9804, 9825, 9844, 9861,
  9876, 9889, 9901, 9912,
] as const;

/** E in basis points for `player` against `opponent`, linear between table steps, capped at a 800 point gap. */
export function expectedBp(player: number, opponent: number): number {
  const diff = player - opponent;
  const d = Math.min(Math.abs(diff), 800);
  const i = Math.floor(d / 20);
  const r = d % 20;
  const e = EXPECTED_BP_TABLE[i]! + Math.trunc(((EXPECTED_BP_TABLE[i + 1]! - EXPECTED_BP_TABLE[i]!) * r) / 20);
  return diff >= 0 ? e : 10000 - e;
}

const SCORE_BP: Record<Result, number> = { win: 10000, draw: 5000, loss: 0 };

/** Rating change: round-half-away-from-zero of K * (S - E). */
export function ratingDelta(player: number, opponent: number, result: Result, k = K_FACTOR): number {
  const num = k * (SCORE_BP[result] - expectedBp(player, opponent));
  const half = num >= 0 ? 5000 : -5000;
  return Math.trunc((num + half) / 10000);
}

/** The new rating after a match. Never below zero. */
export function applyResult(player: number, opponent: number, result: Result): { after: number; delta: number } {
  const raw = ratingDelta(player, opponent, result);
  const after = Math.max(0, player + raw);
  return { after, delta: after - player };
}

// ---------- military ranks (derived from rating, never stored separately) ----------
export const RANKS = [
  { id: "rookie", name: "Rookie", min: 0 },
  { id: "cadet", name: "Cadet", min: 800 },
  { id: "lieutenant", name: "Lieutenant", min: 1000 },
  { id: "captain", name: "Captain", min: 1200 },
  { id: "major", name: "Major", min: 1400 },
  { id: "colonel", name: "Colonel", min: 1600 },
  { id: "general", name: "General", min: 1800 },
] as const;
export type MilRank = (typeof RANKS)[number];

export function rankIndex(rating: number): number {
  let idx = 0;
  RANKS.forEach((r, i) => { if (rating >= r.min) idx = i; });
  return idx;
}
export const rankFor = (rating: number): MilRank => RANKS[rankIndex(rating)]!;

export interface RankProgress { rank: MilRank; next: MilRank | null; into: number; span: number; remaining: number; fraction: number }
export function rankProgress(rating: number): RankProgress {
  const i = rankIndex(rating);
  const rank = RANKS[i]!;
  const next = RANKS[i + 1] ?? null;
  if (!next) return { rank, next, into: rating - rank.min, span: 0, remaining: 0, fraction: 1 };
  const span = next.min - rank.min;
  const into = rating - rank.min;
  return { rank, next, into, span, remaining: next.min - rating, fraction: into / span };
}

// ---------- bot opponents: fixed ratings, one per enemy profile ----------
export const BOTS = [
  { id: "garrison", name: "Garrison", rating: 900 },
  { id: "fortress", name: "Fortress", rating: 1100 },
  { id: "blitz", name: "Blitz", rating: 1300 },
  { id: "shadow", name: "Shadow", rating: 1500 },
] as const;
export type BotId = (typeof BOTS)[number]["id"];

/** Ranked matchmaking: the bot whose rating is closest to yours (the weaker one on a tie). */
export function matchBot(rating: number) {
  return [...BOTS].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating) || a.rating - b.rating)[0]!;
}
