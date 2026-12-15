// Ranks, army composition and clash resolution — constants verified against the source of truth.
import type { Piece, Rank, Side } from "./types.ts";

export const BOARD_W = 8;
export const BOARD_H = 6;
export const TILES = BOARD_W * BOARD_H;

/** Rank values used for tie resolution; 0 for immobile/special ranks. */
export const RANK_VALUE: Record<Rank, number> = {
  flag: 0,
  spy: 1,
  scout: 2,
  miner: 3,
  general: 8,
  marshal: 10,
  bomb: 0,
};

export const RANK_NAME: Record<Rank, string> = {
  flag: "HQ",
  spy: "Spy",
  scout: "Scout",
  miner: "Miner",
  general: "General",
  marshal: "Marshal",
  bomb: "Bomb",
};

/** Base army: 16 cards per side (4 Scouts, 3 Generals, 3 Miners, 3 Bombs, 1 Marshal, 1 Spy, 1 HQ).
 *  First 8 are the far row, last 8 the home row, as the player sees their own side. */
export const BASE_ARMY: Rank[] = [
  "scout", "general", "miner", "marshal", "scout", "miner", "general", "scout",
  "bomb", "bomb", "spy", "flag", "miner", "bomb", "general", "scout",
];

export const MOBILE_RANKS: Rank[] = ["spy", "scout", "miner", "general", "marshal"];
export const still = (p: Piece) => !MOBILE_RANKS.includes(p.t);

/** Effective value in a clash: rank + 0.5 for any chevron. */
export function value(p: Piece): number {
  return RANK_VALUE[p.t] + (p.k ? 0.5 : 0);
}

export interface ClashOutcome {
  result: "a" | "d" | "both";
  msg: string;
}

/**
 * Clash resolution, same as the contract: HQ capture wins; Bombs stop everyone but the Miner;
 * a Spy that attacks a Marshal or a General wins (attacked, it loses like any low rank);
 * otherwise higher effective value wins and equal values destroy both.
 */
export function resolveClash(a: Piece, d: Piece): ClashOutcome {
  if (d.t === "flag") return { result: "a", msg: "HQ captured" };
  if (d.t === "bomb") {
    return a.t === "miner"
      ? { result: "a", msg: "Miner defuses Bomb" }
      : { result: "d", msg: "Bomb destroys " + RANK_NAME[a.t] };
  }
  if (a.t === "spy" && (d.t === "marshal" || d.t === "general")) {
    return { result: "a", msg: `Spy eliminates ${RANK_NAME[d.t]}` };
  }
  const va = value(a);
  const vd = value(d);
  if (va > vd) return { result: "a", msg: `${RANK_NAME[a.t]} takes ${RANK_NAME[d.t]}` };
  if (va < vd) return { result: "d", msg: `${RANK_NAME[d.t]} holds against ${RANK_NAME[a.t]}` };
  return { result: "both", msg: "Mutual destruction" };
}

export type ArmyUnit = { t: Rank; k: number } | null;

/**
 * Builds a 16-slot deployment list for one side (the engine maps index i to tile 32+i for you,
 * tile i for the enemy). The HQ always starts on that side's back row. When a campaign roster exists it is used
 * verbatim (survivors with chevrons, gaps for the fallen); if fewer than MIN_FORCE
 * units remain, fresh conscripts fill the gap (working default).
 */
export function buildArmy(side: Side, roster: { t: Rank; k: number }[] | null, rand: () => number): ArmyUnit[] {
  const SLOTS = BASE_ARMY.length; // 16
  let list: { t: Rank; k: number }[];
  if (roster && roster.length) {
    const has = (t: Rank) => roster.some((u) => u.t === t);
    list = roster.map((u) => ({ ...u }));
    // conscripts: pad to MIN_FORCE with fresh base units of missing types
    const MIN_FORCE = 8;
    if (list.length < MIN_FORCE) {
      const missing: Rank[] = [];
      const counts = new Map<Rank, number>();
      for (const u of BASE_ARMY) counts.set(u, (counts.get(u) ?? 0) + 1);
      for (const u of list) counts.set(u.t, Math.max(0, (counts.get(u.t) ?? 0) - 1));
      for (const [t, n] of counts) for (let i = 0; i < n; i++) missing.push(t);
      const shuffled = [...missing].sort(() => rand() - 0.5);
      while (list.length < MIN_FORCE && shuffled.length) {
        const t = shuffled.pop()!;
        if (t !== "flag") list.push({ t, k: 0 });
      }
    }
    if (!has("flag")) list.push({ t: "flag", k: 0 });
    const units: ArmyUnit[] = Array(SLOTS).fill(null);
    list.forEach((u, i) => { if (i < SLOTS) units[i] = u; });
    return placeFlag(units, side, rand);
  }
  return placeFlag(BASE_ARMY.map((t) => ({ t, k: 0 }) as ArmyUnit), side, rand);
}

function placeFlag(units: ArmyUnit[], side: Side, rand: () => number): ArmyUnit[] {
  // back row: indices 0-7 (tiles 0-7) for the enemy, 8-15 (tiles 40-47) for you
  const backRowStart = side === 0 ? 0 : BOARD_W;
  const fi = units.findIndex((u) => u && u.t === "flag");
  if (fi >= 0 && (fi < backRowStart || fi >= backRowStart + BOARD_W)) {
    const t = backRowStart + Math.floor(rand() * BOARD_W);
    [units[fi], units[t]] = [units[t], units[fi]];
  }
  return units;
}
