// The browser half of a duel: two real players, one on-chain match. See docs/MULTIPLAYER.md.
//
// Both players commit an army root on-chain (create_duel / join_duel), then play by swapping signed messages through
// a relay. Every move is signed over the hash of the WHOLE move history, so the last two signatures (one from each
// player) are all the contract needs to settle. The relay only carries messages: it cannot forge a move (the
// signatures are checked against the keys on-chain), a rank (every reveal is checked against the committed army), or
// a result (the contract replays the game itself).
//
// Side 1 (HOME) is whoever joined and moves first; side 2 (AWAY) is whoever created the duel. The board is always in
// the contract's coordinates: HOME at the bottom, AWAY at the top. The screen turns it round for AWAY.
import { ec } from "starknet";
import {
  ARMY, COLS, HQ, LAYOUTS, NIGHTSTORM, PIECES, RAILYARD, TILES, apply, armyRoot, holdScore, legalMoves, onBackRow, pack, poseidon, raining, startTile,
  type Army, type Board, type Move,
} from "./engine.ts";

const hx = (x: string | number | bigint) => "0x" + BigInt(x).toString(16);
/** A random army with the HQ on the back row of `side`'s half. Index i starts on tile startTile(side, i). */
function randomArmy(side: Side): number[] {
  const ranks = [...ARMY];
  for (let i = ranks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ranks[i], ranks[j]] = [ranks[j]!, ranks[i]!];
  }
  const hq = ranks.indexOf(HQ);
  if (!onBackRow(side, startTile(side, hq))) {
    const back = [...Array(PIECES).keys()].filter((i) => onBackRow(side, startTile(side, i)));
    const to = back[Math.floor(Math.random() * back.length)]!;
    [ranks[hq], ranks[to]] = [ranks[to]!, ranks[hq]!];
  }
  return ranks;
}

export type Side = 1 | 2;
export const other = (s: Side): Side => (s === 1 ? 2 : 1);
/** HOME makes move 0, 2, 4...; AWAY makes move 1, 3, 5... Same as `mover_side` in duel.cairo. */
export const moverOf = (index: number): Side => (index % 2 === 0 ? 1 : 2);

/** Missions a duel can be played on: the ones with no one-sided rules. */
export const DUEL_MISSIONS = [0, RAILYARD, NIGHTSTORM] as const;
/** Ranked duels are always Coastline on layout 1, as the contract insists. */
export const RANKED_LAYOUT = 1;

export interface Sig { r: string; s: string }
export interface Reveal { index: number; rank: number; salt: string }
export interface Terms { layout: number; mission: number; ranked: boolean; ratingGap: number }

/** One thing sent through the relay. `side` is who claims to have sent it; everything inside is checked. */
export type Msg =
  | { t: "hello"; leaves: string[] }
  | { t: "move"; n: number; from: number; to: number; sig: Sig; reveal?: Reveal }
  | { t: "defend"; n: number; reveal: Reveal }
  | { t: "army"; army: Army };
export interface Posted { seq: number; side: Side; body: Msg }

export interface Relay {
  post(duel: number, side: Side, body: Msg): Promise<void>;
  /** Messages after `after`, oldest first. May wait up to `waitSec` for a new one. */
  poll(duel: number, after: number, waitSec: number): Promise<Posted[]>;
}

export interface Cell { side: Side; rank: number; kills: number; idx: number }

/** What the contract knows about the duel, as far as the protocol needs it. */
export interface ChainDuel {
  creator: string; joiner: string; creatorRoot: string; joinerRoot: string; creatorKey: string; joinerKey: string;
  status: number; layout: number; mission: number; ranked: boolean; anchorN: number; anchorHash: string;
  waitingOn: number; clockEnd: number; demand: number; deadline: number;
}
/** 0 open, 1 active, 2 settling, 3 creator won, 4 joiner won, 5 voided. */
export const DUEL_STATUS = { open: 0, active: 1, settling: 2, creatorWon: 3, joinerWon: 4, voided: 5 } as const;

const tag = (s: string) => "0x" + [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
const DUEL_TAG = tag("CIPHER_DUEL");
const STEP_TAG = tag("CIPHER_STEP");

const leaf = (i: number, rank: number, salt: string) => hx(poseidon([i, rank, salt]));
const randomSalt = () => hx("0x" + Array.from(crypto.getRandomValues(new Uint8Array(31)), (b) => b.toString(16).padStart(2, "0")).join(""));
const oneStep = (from: number, to: number) =>
  Math.abs(Math.floor(to / COLS) - Math.floor(from / COLS)) + Math.abs((to % COLS) - (from % COLS)) === 1;
const span = (xs: (string | number)[]) => [xs.length, ...xs];

// ---------- hashes and signatures, the same as duel.cairo ----------

/** The hash every move history starts from: `start_hash` in duel.cairo. */
export const startHash = (chainId: string, game: string, id: number, creatorRoot: string, joinerRoot: string) =>
  hx(poseidon([DUEL_TAG, chainId, game, id, creatorRoot, joinerRoot]));
/** The history hash after one more move. */
export const stepHash = (prev: string, from: number, to: number) => hx(poseidon([prev, from * 64 + to]));
/** What a player signs once `n` moves are played, with `hash` the hash of that history. `step_msg` in duel.cairo. */
export const stepMessage = (chainId: string, game: string, id: number, n: number, hash: string) =>
  hx(poseidon([STEP_TAG, chainId, game, id, n, hash]));

export const newMoveKey = () => {
  const priv = "0x" + Array.from(ec.starkCurve.utils.randomPrivateKey(), (b) => b.toString(16).padStart(2, "0")).join("");
  return { priv, pub: hx(ec.starkCurve.getStarkKey(priv)) };
};
const sign = (message: string, priv: string): Sig => {
  const s = ec.starkCurve.sign(message, priv);
  return { r: hx(s.r), s: hx(s.s) };
};
const verify = (sig: Sig, message: string, pub: string): boolean => {
  try { return ec.starkCurve.verify({ r: BigInt(sig.r), s: BigInt(sig.s) } as never, message, pub); } catch { return false; }
};

/** A private duel's invite: poseidon(secret). */
export const inviteOf = (secret: string) => hx(poseidon([secret]));
export const newInviteSecret = () => randomSalt();

/** A Piece for the contract: the 16 leaves let it check one reveal against the root without seeing the rest. */
const pieceCalldata = (army: Army | null, index: number | null): (string | number)[] => {
  if (!army || index === null) return [0, 0, 0, 0];
  const leaves = army.ranks.map((r, i) => leaf(i, r, army.salts[i]!));
  return [index, army.ranks[index]!, army.salts[index]!, ...span(leaves)];
};

/** Everything that must survive a page refresh to keep playing. The army and the key are secrets: this stays on the device. */
export interface DuelSave {
  id: number; side: Side; army: Army; keyPriv: string; keyPub: string; terms: Terms;
  moves: Move[]; hashes: string[]; sigs: (Sig | null)[]; revealed: number[]; seq: number;
  theirLeaves: string[]; theirArmy: Army | null;
  /** Ranks of their pieces that have been shown, by piece index. Needed to rebuild the board after a refresh. */
  known: Record<number, number>;
  awaiting: { n: number; from: number; to: number } | null;
}

export type Phase = "waiting" | "playing" | "over";

export class DuelGame {
  readonly id: number;
  readonly side: Side;
  army: Army;
  readonly keyPriv: string;
  readonly keyPub: string;
  terms: Terms;
  mirror: (Cell | null)[] = Array(TILES).fill(null);
  moves: Move[] = [];
  /** hashes[n] is the history hash after n moves; sigs[n] is the signature over (n, hashes[n]) by whoever made move n - 1. */
  hashes: string[] = [];
  sigs: (Sig | null)[] = [null];
  revealed = new Set<number>();
  theirLeaves: string[] = [];
  theirArmy: Army | null = null;
  known = new Map<number, number>();
  theirKey = "";
  theirRoot = "";
  /** Rail yard Control points, indexed by side. */
  control = [0, 0, 0];
  /** My attack on a hidden piece, waiting for the defender to show it. */
  awaiting: { n: number; from: number; to: number } | null = null;
  over: { winner: Side; reason: string } | null = null;
  /** The other player sent something that breaks the rules. Their clock, and the contract, deal with it. */
  trouble: string | null = null;
  seq = 0;
  lastMoveAt = Date.now();
  private chain!: { chainId: string; game: string };
  private readonly relay: Relay;

  constructor(id: number, side: Side, army: Army, key: { priv: string; pub: string }, terms: Terms, relay: Relay) {
    this.relay = relay; this.id = id; this.side = side; this.army = army; this.keyPriv = key.priv; this.keyPub = key.pub; this.terms = terms;
  }

  /** A fresh army and a key for one duel. The deploy screen shuffles the ranks; the salts are made here. */
  static prepare(ranks: number[], side: Side): { army: Army; key: { priv: string; pub: string } } {
    if (!onBackRow(side, startTile(side, ranks.indexOf(HQ)))) throw new Error("The HQ must start on the back row.");
    return { army: { ranks, salts: ranks.map(() => randomSalt()) }, key: newMoveKey() };
  }
  static randomRanks(side: Side): number[] { return randomArmy(side); }

  get root() { return hx(armyRoot(this.army)); }
  get myLeaves() { return this.army.ranks.map((r, i) => leaf(i, r, this.army.salts[i]!)); }
  get phase(): Phase { return this.over ? "over" : this.theirLeaves.length === PIECES ? "playing" : "waiting"; }
  get myKey() { return this.keyPub; }

  /** Called once both sides are on-chain. */
  begin(chain: { chainId: string; game: string }, onchain: ChainDuel) {
    this.chain = chain;
    this.theirKey = hx(this.side === 1 ? onchain.creatorKey : onchain.joinerKey);
    this.theirRoot = hx(this.side === 1 ? onchain.creatorRoot : onchain.joinerRoot);
    if (this.hashes.length === 0) this.hashes = [startHash(chain.chainId, chain.game, this.id, hx(onchain.creatorRoot), hx(onchain.joinerRoot))];
    this.terms = { layout: onchain.layout, mission: onchain.mission, ranked: onchain.ranked, ratingGap: this.terms.ratingGap };
    this.mirror = Array(TILES).fill(null);
    for (let i = 0; i < PIECES; i++) {
      this.mirror[startTile(this.side, i)] = { side: this.side, rank: this.army.ranks[i]!, kills: 0, idx: i };
      this.mirror[startTile(other(this.side), i)] = { side: other(this.side), rank: -1, kills: 0, idx: i };
    }
    for (const c of this.mirror) if (c && c.side !== this.side && this.known.has(c.idx)) c.rank = this.known.get(c.idx)!;
    // a saved game is rebuilt from its moves
    const saved = this.moves; this.moves = []; this.hashes = [this.hashes[0]!]; const sigs = this.sigs; this.sigs = [null];
    this.replaySaved(saved, sigs);
  }

  private replaySaved(moves: Move[], sigs: (Sig | null)[]) {
    for (const mv of moves) {
      const n = this.moves.length + 1;
      this.hashes.push(stepHash(this.hashes[n - 1]!, mv[0], mv[1]));
      this.sigs[n] = sigs[n] ?? null;
      this.moves.push(mv);
      if (this.awaiting && this.awaiting.n === n) continue; // my attack is still waiting for the defender
      this.playOnMirror(mv, moverOf(n - 1));
    }
  }

  async hello() { await this.relay.post(this.id, this.side, { t: "hello", leaves: this.myLeaves }); }

  // ---------- whose turn ----------

  get toMove(): Side { return moverOf(this.moves.length); }
  get myTurn() { return this.phase === "playing" && !this.awaiting && this.toMove === this.side; }
  legal(): Move[] {
    if (!this.myTurn) return [];
    return legalMoves(this.mirror as Board, this.side, this.terms.layout, raining(this.terms.mission, this.moves.length));
  }
  view(tile: number): { side: Side; rank: number | null; kills: number } | null {
    const c = this.mirror[tile];
    return c ? { side: c.side, rank: c.rank >= 0 ? c.rank : null, kills: c.kills } : null;
  }

  // ---------- my move ----------

  async move(mv: Move): Promise<void> {
    if (!this.legal().some(([f, t]) => f === mv[0] && t === mv[1])) throw new Error("That move is not legal.");
    const piece = this.mirror[mv[0]]!;
    const target = this.mirror[mv[1]];
    // A clash, or any move that is not one orthogonal step, shows the moving piece to the other player.
    const needsReveal = !this.revealed.has(piece.idx) && (!!target || !oneStep(mv[0], mv[1]));
    if (target || !oneStep(mv[0], mv[1])) this.revealed.add(piece.idx);
    const n = this.moves.length + 1;
    const hash = stepHash(this.hashes[n - 1]!, mv[0], mv[1]);
    const sig = sign(stepMessage(this.chain.chainId, this.chain.game, this.id, n, hash), this.keyPriv);
    this.moves.push(mv); this.hashes[n] = hash; this.sigs[n] = sig; this.lastMoveAt = Date.now();
    if (target) this.awaiting = { n, from: mv[0], to: mv[1] };
    else this.playOnMirror(mv, this.side);
    await this.relay.post(this.id, this.side, { t: "move", n, from: mv[0], to: mv[1], sig, ...(needsReveal ? { reveal: this.reveal(piece.idx) } : {}) });
    if (!this.awaiting) await this.afterMove(this.side);
  }

  private reveal(idx: number): Reveal { return { index: idx, rank: this.army.ranks[idx]!, salt: this.army.salts[idx]! }; }

  // ---------- messages from the other player ----------

  /** Reads everything new from the relay. Returns true if the board changed. */
  async sync(waitSec = 0): Promise<boolean> {
    const posted = await this.relay.poll(this.id, this.seq, waitSec);
    let changed = false;
    for (const p of posted) {
      this.seq = Math.max(this.seq, p.seq);
      if (p.side === this.side) continue;
      if (await this.receive(p.body)) changed = true;
    }
    return changed;
  }

  private async receive(m: Msg): Promise<boolean> {
    const them = other(this.side);
    if (m.t === "hello") {
      if (this.theirLeaves.length === PIECES) return false;
      if (!Array.isArray(m.leaves) || m.leaves.length !== PIECES) return false;
      if (hx(poseidon(m.leaves.map(hx))) !== hx(this.theirRoot)) return false; // not their army
      this.theirLeaves = m.leaves.map(hx);
      return true;
    }
    if (this.theirLeaves.length !== PIECES) return false; // wait for their hello
    if (m.t === "defend") return this.onDefend(m);
    if (m.t === "army") return this.onArmy(m.army);
    if (m.t !== "move") return false;

    const n = this.moves.length + 1;
    if (m.n !== n || this.toMove !== them || this.awaiting || this.over) return false;
    if (!Number.isInteger(m.from) || !Number.isInteger(m.to) || m.from < 0 || m.from >= TILES || m.to < 0 || m.to >= TILES) return false;
    const hash = stepHash(this.hashes[n - 1]!, m.from, m.to);
    if (!verify(m.sig, stepMessage(this.chain.chainId, this.chain.game, this.id, n, hash), this.theirKey)) { this.trouble = "A move with a bad signature was ignored."; return false; }

    const piece = this.mirror[m.from];
    const target = this.mirror[m.to];
    if (!piece || piece.side !== them || target?.side === them) { this.trouble = "The other player made an impossible move."; return false; }
    const mustShow = !!target || !oneStep(m.from, m.to);
    if (m.reveal) this.learn(m.reveal, piece);
    if (mustShow && piece.rank < 0) { this.trouble = "The other player did not show a piece that had to be shown."; return false; }
    if (!this.looksLegal(them, piece, m.from, m.to)) { this.trouble = "The other player made an illegal move. Their clock is running."; return false; }

    this.moves.push([m.from, m.to]); this.hashes[n] = hash; this.sigs[n] = m.sig; this.lastMoveAt = Date.now();
    if (target) {
      // they attack my piece: show it so the clash can be played out on both sides
      this.revealed.add(target.idx);
      await this.relay.post(this.id, this.side, { t: "defend", n, reveal: this.reveal(target.idx) });
    }
    this.playOnMirror([m.from, m.to], them);
    await this.afterMove(them);
    return true;
  }

  /** The defender showed the piece I attacked. */
  private async onDefend(m: { n: number; reveal: Reveal }): Promise<boolean> {
    const a = this.awaiting;
    if (!a || m.n !== a.n) return false;
    const target = this.mirror[a.to];
    if (!target || target.idx !== m.reveal.index) return false;
    this.learn(m.reveal, target);
    if (target.rank < 0) return false;
    this.awaiting = null;
    this.playOnMirror([a.from, a.to], this.side);
    await this.afterMove(this.side);
    return true;
  }

  /** Their whole army, sent when they have lost. Checked against their commitment. */
  private async onArmy(army: Army): Promise<boolean> {
    if (!army || army.ranks?.length !== PIECES || army.salts?.length !== PIECES) return false;
    if (hx(armyRoot({ ranks: army.ranks, salts: army.salts.map(hx) })) !== hx(this.theirRoot)) return false;
    if ([...army.ranks].sort((a, b) => a - b).join() !== [...ARMY].sort((a, b) => a - b).join()) return false;
    this.theirArmy = { ranks: army.ranks, salts: army.salts.map(hx) };
    army.ranks.forEach((r, i) => this.known.set(i, r));
    // If I am the one who just moved and they cannot, they are pinned: they lose.
    if (!this.over && this.toMove === other(this.side)) {
      const b = this.mirror.map((c) => (c ? { ...c, rank: c.side === this.side ? c.rank : this.theirArmy!.ranks[c.idx]! } : null)) as Board;
      if (legalMoves(b, other(this.side), this.terms.layout, raining(this.terms.mission, this.moves.length)).length === 0) {
        this.over = { winner: this.side, reason: "The enemy has no legal move" };
      }
    }
    return true;
  }

  /** A reveal must hash to the leaf they committed to for that piece, and be for the piece in question. */
  private learn(rv: Reveal, piece: Cell) {
    if (!rv || rv.index !== piece.idx || !Number.isInteger(rv.rank) || !ARMY.includes(rv.rank)) return;
    if (leaf(rv.index, rv.rank, rv.salt) !== this.theirLeaves[rv.index]) { this.trouble = "A card was shown that does not match their commitment."; return; }
    piece.rank = rv.rank;
    this.known.set(rv.index, rv.rank);
  }

  /** Can this piece go there? With the rank hidden, an orthogonal step is the most it can be held to. */
  private looksLegal(side: Side, piece: Cell, from: number, to: number): boolean {
    const grounded = raining(this.terms.mission, this.moves.length);
    if (piece.rank >= 0) return legalMoves(this.mirror as Board, side, this.terms.layout, grounded).some(([f, t]) => f === from && t === to);
    return oneStep(from, to) && !LAYOUTS[this.terms.layout]!.has(to);
  }

  /** Applies a move that has been signed and (for a clash) shown by both players. */
  private playOnMirror(mv: Move, by: Side) {
    const hq = apply(this.mirror as Board, mv);
    if (hq) { this.over = { winner: by, reason: "HQ captured" }; return; }
    if (this.terms.mission === RAILYARD && holdScore(this.mirror as Board, by, this.control) === 2) this.over = { winner: by, reason: "Tower control" };
  }

  /** After a move is played out: has the side to move lost? If I am it, I say so and show my army. */
  private async afterMove(_by: Side) {
    if (!this.over && this.toMove === this.side && legalMoves(this.mirror as Board, this.side, this.terms.layout, raining(this.terms.mission, this.moves.length)).length === 0) {
      this.over = { winner: other(this.side), reason: "You have no legal move" };
    }
    if (this.over && this.over.winner !== this.side) await this.concede();
  }

  /** I lost: show my army so the winner can settle without a dispute. */
  async concede() { await this.relay.post(this.id, this.side, { t: "army", army: this.army }); }

  // ---------- on-chain calls ----------

  static createCalldata(root: string, keyPub: string, terms: Terms, invite: string): string[] {
    return [root, keyPub, String(terms.layout), String(terms.mission), terms.ranked ? "1" : "0", String(terms.ratingGap), invite].map(String);
  }
  static joinCalldata(id: number, root: string, keyPub: string, secret: string): string[] { return [String(id), root, keyPub, secret]; }

  private armies(): { home: Army; away: Army } | null {
    const mine = this.army, theirs = this.theirArmy;
    if (!theirs) return null;
    return this.side === 1 ? { home: mine, away: theirs } : { home: theirs, away: mine };
  }
  private lastTwo(): string[] {
    const n = this.moves.length;
    const last = this.sigs[n], prev = this.sigs[n - 1];
    if (n < 2 || !last || !prev) throw new Error("The game is too short, or a signature is missing.");
    return [last.r, last.s, prev.r, prev.s];
  }
  private movesCalldata(): (string | number)[] { return [this.id, this.moves.length, ...span(pack(this.moves))]; }
  private armyCalldata = (a: Army): (string | number)[] => [...span(a.ranks), ...span(a.salts)];

  /** The winner's one transaction, once the loser has shown their army. Null until then. */
  settleCalldata(): string[] | null {
    const a = this.armies();
    if (!this.over || !a) return null;
    return [...this.movesCalldata(), ...this.armyCalldata(a.home), ...this.armyCalldata(a.away), ...this.lastTwo()].map(String);
  }
  /** If the loser never shows their army: submit the result with only mine, and they must show theirs in time or lose. */
  submitCalldata(): string[] {
    if (!this.over) throw new Error("The game is not over.");
    return [...this.movesCalldata(), ...this.armyCalldata(this.army), ...this.lastTwo()].map(String);
  }
  /** The other player has gone quiet. Posts the last state we both signed and starts their clock. */
  challengeCalldata(): string[] {
    const n = this.moves.length;
    const empty = pieceCalldata(null, null);
    if (n === 0) return [String(this.id), "0", "0", "0", "0", "0", "0", "0", "0", "255", ...empty.map(String)];
    const mine = this.moves[n - 1]!, sig = this.sigs[n]!, prev = this.sigs[n - 1] ?? { r: "0", s: "0" };
    // I attacked a piece they have not shown: demand it, and show the attacker
    const demand = this.awaiting ? this.mirror[this.awaiting.to]!.idx : 255;
    const piece = this.awaiting ? pieceCalldata(this.army, this.mirror[this.awaiting.from]!.idx) : empty;
    return [String(this.id), String(n), this.hashes[n - 1]!, prev.r, prev.s, String(mine[0]), String(mine[1]), sig.r, sig.s, String(demand), ...piece.map(String)];
  }
  /** I am being waited on. My next move is the one after `anchorN` moves: the one I already signed, or one I make now. */
  answerCalldata(anchorN: number, demand: number): string[] | null {
    const mv = this.moves[anchorN], sig = this.sigs[anchorN + 1];
    if (!mv || !sig) return null;
    const piece = demand < 16 ? pieceCalldata(this.army, demand) : pieceCalldata(null, null);
    return [String(this.id), String(mv[0]), String(mv[1]), sig.r, sig.s, ...piece.map(String)];
  }

  // ---------- saving ----------

  toSave(): DuelSave {
    return {
      id: this.id, side: this.side, army: this.army, keyPriv: this.keyPriv, keyPub: this.keyPub, terms: this.terms,
      moves: this.moves, hashes: this.hashes, sigs: this.sigs, revealed: [...this.revealed], seq: this.seq,
      theirLeaves: this.theirLeaves, theirArmy: this.theirArmy, known: Object.fromEntries(this.known), awaiting: this.awaiting,
    };
  }
  static fromSave(s: DuelSave, relay: Relay): DuelGame {
    const g = new DuelGame(s.id, s.side, s.army, { priv: s.keyPriv, pub: s.keyPub }, s.terms, relay);
    g.moves = s.moves; g.hashes = s.hashes; g.sigs = s.sigs; g.revealed = new Set(s.revealed); g.seq = 0;
    g.theirLeaves = s.theirLeaves; g.theirArmy = s.theirArmy; g.awaiting = s.awaiting;
    g.known = new Map(Object.entries(s.known ?? {}).map(([k, v]) => [Number(k), v]));
    return g;
  }
}
