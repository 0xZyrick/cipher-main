// Battle engine — pure state machine, no UI coupling (Phase A port).
// Every rule and constant is lifted verbatim from the verified source of truth.
import { BOARD_W, TILES, RANK_NAME, resolveClash, buildArmy } from "./ranks.ts";
import {
  HAZARDS0, TOWER, EXT_BAND, HOME_START, HOME_BACK, KOH_TARGET, DEPOTS_TARGET, ORDER_COST,
  legalMoves, canAct, AIRDROP_MAX_RANK,
} from "./board.ts";
import { initRng, nextFloat, nextInt, shuffle } from "./rng.ts";
import { think } from "./ai.ts";
import type {
  BattleConfig, BattleEvent, BattleState, Piece, Rank, Side,
} from "./types.ts";

export function tileName(i: number): string {
  return String.fromCharCode(65 + (i % BOARD_W)) + (Math.floor(i / BOARD_W) + 1);
}

function mkPiece(s: BattleState, t: Rank, side: Side, k = 0): Piece {
  return { id: `p${s.seq++}`, t, side, k, seen: false, moved: false };
}

export function createBattle(cfg: BattleConfig): BattleState {
  const s: BattleState = {
    board: Array(TILES).fill(null),
    phase: "deploy",
    turn: 1,
    cp: Math.max(cfg.upgrades.includes("signals") ? 3 : 0, cfg.cp ?? 0),
    control: [0, 0],
    depotsWrecked: 0,
    turns: 0,
    hazards: [...HAZARDS0],
    smoke: null,
    last: null,
    lastBy: null,
    lost: [],
    log: [],
    over: null,
    overReason: "",
    mission: cfg.mission,
    profile: cfg.profile,
    upgrades: [...cfg.upgrades],
    rain: false,
    rngState: initRng(cfg.seed),
    seq: 0,
    reconPeek: [],
    intelNote: "",
    officersLost: false,
    gifts: cfg.gifts ? [] : undefined,
    limit: cfg.limit,
    short: cfg.short,
  };

  if (cfg.clearHazards && s.hazards.length) s.hazards.splice(nextInt(s, s.hazards.length), 1);

  // deploy armies: you on tiles 32-47, the enemy on tiles 0-15 in a shuffled formation
  const you = buildArmy(1, cfg.roster, () => nextFloat(s));
  const foe = shuffle(s, buildArmy(0, null, () => nextFloat(s)));
  const hq = foe.findIndex((u) => u?.t === "flag");
  if (hq >= BOARD_W) {
    const to = nextInt(s, BOARD_W);
    [foe[hq], foe[to]] = [foe[to]!, foe[hq]!];
  }
  you.forEach((u, idx) => { if (u) s.board[HOME_START + idx] = mkPiece(s, u.t, 1, u.k); });
  foe.forEach((u, idx) => { if (u) s.board[idx] = mkPiece(s, u.t, 0, u.k); });

  // mission setup
  if (cfg.mission === "enemycommand") {
    const scouts = s.board.filter((p): p is Piece => !!p && p.side === 0 && p.t === "scout");
    shuffle(s, scouts).slice(0, 3).forEach((p) => { p.depot = true; });
  }
  if (cfg.mission === "extraction") {
    let gen = s.board.find((p) => p && p.side === 1 && p.t === "general");
    if (!gen) {
      // a campaign roster with no General left still needs someone to escort
      gen = mkPiece(s, "general", 1);
      s.board[s.board.findIndex((p, i) => i >= HOME_START && !p)] = gen;
    }
    gen.vip = true;
  }
  // Veteran officers perk: the Marshal and one General start promoted
  if (cfg.upgrades.includes("vets")) {
    for (const rank of ["marshal", "general"] as const) {
      const p = s.board.find((q) => q && q.side === 1 && q.t === rank);
      if (p) p.k = Math.max(p.k, 1);
    }
  }
  // Recon Post: 4 random enemy cards revealed transiently at battle start
  if (cfg.recon || cfg.peek) {
    const foeTiles = s.board.map((p, i) => (p && p.side === 0 ? i : -1)).filter((i) => i >= 0);
    s.reconPeek = shuffle(s, foeTiles).slice(0, cfg.recon ? 4 : cfg.peek);
  }
  return s;
}

// ---------- deploy phase ----------
export function deploySwap(s: BattleState, a: number, b: number): boolean {
  if (s.phase !== "deploy" || a < HOME_START || b < HOME_START) return false;
  // the HQ is locked to the back row
  if (s.board[a]?.t === "flag" && b < HOME_BACK) return false;
  if (s.board[b]?.t === "flag" && a < HOME_BACK) return false;
  [s.board[a], s.board[b]] = [s.board[b], s.board[a]];
  return true;
}

/** Quick auto-deploy: reshuffle your pieces (gaps stay gaps), HQ kept on the back row. */
export function autoDeploy(s: BattleState): void {
  const tiles: number[] = [];
  for (let i = HOME_START; i < TILES; i++) if (s.board[i]) tiles.push(i);
  const mixed = shuffle(s, tiles.map((i) => s.board[i]!));
  tiles.forEach((i, n) => { s.board[i] = mixed[n]!; });
  const hq = s.board.findIndex((p) => p?.side === 1 && p.t === "flag");
  if (hq >= 0 && hq < HOME_BACK) {
    const to = HOME_BACK + nextInt(s, BOARD_W);
    [s.board[hq], s.board[to]] = [s.board[to], s.board[hq]];
  }
}

export function lockFormations(s: BattleState): BattleEvent[] {
  const ev: BattleEvent[] = [];
  if (s.phase !== "deploy") return ev;
  s.phase = "battle";
  s.turn = 1;
  if (s.short) {
    // both front rows step forward, so the first clash is on turn one
    for (let c = 0; c < BOARD_W; c++) {
      for (const [from, to] of [[HOME_START + c, HOME_START - BOARD_W + c], [BOARD_W + c, 2 * BOARD_W + c]] as const) {
        if (s.board[from] && !s.board[to] && !s.hazards.includes(to)) {
          s.board[to] = s.board[from];
          s.board[from] = null;
        }
      }
    }
  }
  // placed after any opening advance, so a gift never sits under a card
  if (s.gifts) {
    const free = [];
    for (let i = 2 * BOARD_W; i < HOME_START; i++) if (!s.board[i] && !s.hazards.includes(i)) free.push(i);
    s.gifts = shuffle(s, free).slice(0, 2);
  }
  ev.push({ type: "deploy" });
  return ev;
}

// ---------- clash support ----------
function endGame(s: BattleState, result: "victory" | "defeat", reason: string, ev: BattleEvent[]): void {
  if (s.over) return;
  s.over = result;
  s.overReason = reason;
  ev.push({ type: result === "victory" ? "win" : "lose", side: result === "victory" ? 1 : 0, reason });
}

function checkOfficerLoss(s: BattleState): void {
  if (s.lost.some((p) => p.side === 1 && (p.t === "marshal" || p.t === "general"))) s.officersLost = true;
}

function buildIntelNote(s: BattleState, a: Piece, d: Piece, at: number, aWasHidden: boolean): void {
  if (d.side !== 1) return;
  const officer = d.t === "marshal" || d.t === "general";
  const hq = d.t === "flag";
  if (officer && aWasHidden) {
    s.intelNote = `Your ${RANK_NAME[d.t]} was eliminated by a hidden ${RANK_NAME[a.t]} on ${tileName(at)}.`;
  } else if (hq) {
    s.intelNote = `Your HQ fell on ${tileName(at)} to the ${RANK_NAME[a.t]}.`;
  } else if (!s.intelNote && officer) {
    s.intelNote = `Your ${RANK_NAME[d.t]} fell in a head-on clash on ${tileName(at)}.`;
  }
}

/** Marshal with 2+ chevrons (or a Night-vision Scout) spots adjacent enemies after moving. */
function spotReveal(s: BattleState, a: Piece, to: number, ev: BattleEvent[]): void {
  if (a.side !== 1) return;
  const nightScout = a.t === "scout" && s.upgrades.includes("night");
  const peekMarshal = a.t === "marshal" && a.k >= 2;
  if (!nightScout && !peekMarshal) return;
  const around = [to - BOARD_W, to + BOARD_W, to % BOARD_W ? to - 1 : -1, to % BOARD_W < BOARD_W - 1 ? to + 1 : -1];
  for (const n of around) {
    const q = n >= 0 && n < TILES ? s.board[n] : null;
    if (q && q.side === 0) ev.push({ type: "spot", to: n, msg: "spot" });
  }
}

/** Christmas: first card onto a gift opens it. Yours pays 2 CP and shows an enemy card; the enemy's just takes it. */
function openGift(s: BattleState, to: number, side: Side, ev: BattleEvent[]): void {
  if (!s.gifts?.includes(to)) return;
  s.gifts = s.gifts.filter((i) => i !== to);
  if (side === 1) {
    s.cp += 2;
    const hidden = s.board.map((p, i) => (p && p.side === 0 && !p.seen ? i : -1)).filter((i) => i >= 0);
    if (hidden.length) ev.push({ type: "spot", to: hidden[nextInt(s, hidden.length)]! });
  }
  ev.push({ type: "gift", side, to });
}

/** One piece action (move or full clash), mutating state and pushing events. */
function act(s: BattleState, from: number, to: number, ev: BattleEvent[]): void {
  const a = s.board[from]!;
  const d = s.board[to];
  s.last = [from, to];
  s.lastBy = a.side;
  a.moved = true;
  // long moves reveal the mover (verified prototype rule)
  const span = Math.abs(to - from);
  if ((span % BOARD_W !== 0 && span > 1) || span > BOARD_W) a.seen = true;
  s.board[from] = null;

  if (!d) {
    s.board[to] = a;
    ev.push({ type: "move", from, to, side: a.side });
    spotReveal(s, a, to, ev);
    openGift(s, to, a.side, ev);
    return;
  }

  const aWasHidden = !a.seen;
  const outcome = resolveClash(a, d);
  a.seen = true;
  d.seen = true;
  ev.push({ type: "clash", from, to, attacker: a, defender: d, result: outcome.result, msg: outcome.msg });

  if (outcome.result !== "both") {
    const w = outcome.result === "a" ? a : d;
    w.k += 1;
    if (w.side === 1) s.cp += 1;
  }
  s.board[to] = outcome.result === "a" ? a : outcome.result === "d" ? d : null;
  if (outcome.result !== "d") s.lost.push(d);
  if (outcome.result !== "a") s.lost.push(a);
  s.log.unshift({ a: a.t, d: d.t, msg: outcome.msg, mine: a.side === 1, r: outcome.result });
  buildIntelNote(s, a, d, to, aWasHidden);
  checkOfficerLoss(s);

  if (d.t === "flag") {
    endGame(s, a.side === 1 ? "victory" : "defeat", "HQ captured", ev);
    return;
  }
  if (!s.over && d.depot && outcome.result !== "d") {
    s.depotsWrecked += 1;
    if (s.depotsWrecked >= DEPOTS_TARGET) endGame(s, "victory", "Depots wrecked", ev);
  }
  if (!s.over && s.lost.some((q) => q.vip)) endGame(s, "defeat", "The General was lost", ev);
}

/** King of the Hill: end your turn holding more of the centre 2x2 than the other side to score. */
function hold(s: BattleState, side: Side, ev: BattleEvent[]): void {
  if (s.mission !== "railyard") return; // the tower only stands in the Rail yard
  const count = (who: Side) => TOWER.filter((i) => s.board[i]?.side === who).length;
  if (count(side) <= count(side === 1 ? 0 : 1)) return;
  s.control[side] += 1;
  if (side === 1) s.cp += 1;
  ev.push({ type: "hold", side });
  if (s.control[side] >= KOH_TARGET) {
    endGame(s, side === 1 ? "victory" : "defeat", "Tower control", ev);
  }
}

/**
 * Full player round: your action, then the enemy's reply.
 * Returns the ordered event list for the UI to animate.
 */
export function tryMove(s: BattleState, from: number, to: number): BattleEvent[] {
  const ev: BattleEvent[] = [];
  if (s.over || s.phase !== "battle" || s.turn !== 1) return ev;
  const p = s.board[from];
  if (!p || p.side !== 1 || !legalMoves(s, from).includes(to)) return ev;

  act(s, from, to, ev);
  if (!s.over && s.mission === "extraction") {
    const vipInBand = s.board.some((q, i) => q && q.vip && EXT_BAND.includes(i));
    if (vipInBand) endGame(s, "victory", "The General reached the line", ev);
  }
  hold(s, 1, ev);

  if (!s.over) {
    if (!canAct(s, 0)) endGame(s, "victory", "The enemy is pinned", ev);
    else {
      const mv = think(s);
      if (mv) {
        act(s, mv[0], mv[1], ev);
        hold(s, 0, ev);
      }
      if (!s.over && !canAct(s, 1)) endGame(s, "defeat", "Your force is pinned", ev);
    }
  }

  // end-of-round bookkeeping
  if (s.smoke && --s.smoke.n <= 0) s.smoke = null;
  s.turns += 1;
  if (!s.over && s.limit && s.turns >= s.limit) endGame(s, "defeat", "Out of time", ev);
  const raining = s.mission === "nightstorm" && s.turns % 4 >= 2;
  if (raining !== s.rain) {
    s.rain = raining;
    ev.push({ type: "rain", raining });
  }
  return ev;
}

// ---------- tactical orders ----------
export function canOrder(s: BattleState, o: "intel" | "smoke" | "drop"): boolean {
  if (s.phase !== "battle" || s.over) return false;
  if (s.cp < ORDER_COST[o]) return false;
  if (o === "drop") return s.lost.some((q) => q.side === 1 && (AIRDROP_MAX_RANK as readonly string[]).includes(q.t));
  return true;
}

export function airdropCandidate(s: BattleState): Piece | null {
  return s.lost.find((q) => q.side === 1 && (AIRDROP_MAX_RANK as readonly string[]).includes(q.t)) ?? null;
}

/** Intercept (2 CP): transiently reveal one enemy card to you. Returns the piece or null. */
export function useIntel(s: BattleState, i: number): Piece | null {
  if (!canOrder(s, "intel")) return null;
  const p = s.board[i];
  if (!p || p.side === 1) return null;
  s.cp -= ORDER_COST.intel;
  return p;
}

/** Smoke (3 CP): block an empty square for two half-turns. */
export function useSmokeOrder(s: BattleState, i: number): boolean {
  if (!canOrder(s, "smoke")) return false;
  if (s.board[i] || s.hazards.includes(i)) return false;
  s.cp -= ORDER_COST.smoke;
  s.smoke = { i, n: 2 };
  return true;
}

/** Airdrop (4 CP): return a lost Scout, Miner or Spy to your back row, chevrons reset. */
export function useAirdrop(s: BattleState, i: number): Piece | null {
  if (!canOrder(s, "drop")) return null;
  if (i < HOME_BACK || s.board[i]) return null;
  const q = airdropCandidate(s);
  if (!q) return null;
  s.cp -= ORDER_COST.drop;
  s.lost.splice(s.lost.indexOf(q), 1);
  q.k = 0;
  q.seen = false;
  s.board[i] = q;
  return q;
}

// ---------- campaign hooks ----------
export interface BattleOutcome {
  victory: boolean;
  turns: number;
  officersLost: boolean;
  primaryObjective: boolean;
  survivors: { t: Rank; k: number }[];
  log: { a: Rank; d: Rank; msg: string; mine: boolean }[];
  intelNote: string;
  reason: string;
}

export function battleOutcome(s: BattleState): BattleOutcome {
  const survivors = s.board
    .filter((p): p is Piece => !!p && p.side === 1 && p.t !== "flag")
    .map((p) => ({ t: p.t, k: p.k }));
  return {
    victory: s.over === "victory",
    turns: s.turns,
    officersLost: s.officersLost,
    primaryObjective: s.over === "victory",
    survivors,
    log: s.log,
    intelNote: s.intelNote || "No actionable intel was recovered from this engagement.",
    reason: s.overReason,
  };
}
