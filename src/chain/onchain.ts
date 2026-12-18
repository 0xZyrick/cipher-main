// The browser half of one match: commits the army, plays through the match server, answers its reveals,
// and produces the settle_match calldata. Mirrors server/test/player.ts, which is tested against the real server.
import {
  ARMY, COLS, EXTRACTION, HQ, PIECES, apply, armyRoot, legalMoves, onBackRow, poseidon, raining, startTile, vipIndex,
  type Army, type Board, type Move,
} from "./engine.ts";

export const hx = (x: string | number | bigint) => "0x" + BigInt(x).toString(16);
const leaf = (i: number, rank: number, salt: string) => hx(poseidon([i, rank, salt]));

export interface MCell { side: 1 | 2; rank: number; kills: number; idx: number }
export interface Reveal { index: number; rank: number; salt: string }
export interface Step {
  events: GameEvent[]; over: { winner: 1 | 2; reason?: string } | null; stalled: boolean;
  /** How many moves the match server allows, when it says. Older servers keep it to themselves. */
  moveLimit?: number;
}
export type GameEvent =
  | { type: "move"; by: 1 | 2; from: number; to: number; piece?: Reveal }
  | { type: "clash"; by: 1 | 2; from: number; to: number; attacker: Reveal; defender: Reveal; result: "a" | "d" | "both" }
  | { type: "hold"; by: 1 | 2; control: number }
  | { type: "wreck"; by: 1 | 2; wrecked: number }
  | { type: "spot" | "over" | "stalled"; [k: string]: unknown };

const randomSalt = () => hx("0x" + Array.from(crypto.getRandomValues(new Uint8Array(31)), (b) => b.toString(16).padStart(2, "0")).join(""));

/** A random army with the HQ on the back row. Index i starts on tile 32 + i. */
export function randomRanks(): number[] {
  const ranks = [...ARMY];
  for (let i = ranks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ranks[i], ranks[j]] = [ranks[j]!, ranks[i]!];
  }
  const hq = ranks.indexOf(HQ);
  if (!onBackRow(1, startTile(1, hq))) {
    const back = [...Array(PIECES).keys()].filter((i) => onBackRow(1, startTile(1, i)));
    const to = back[Math.floor(Math.random() * back.length)]!;
    [ranks[hq], ranks[to]] = [ranks[to]!, ranks[hq]!];
  }
  return ranks;
}

export interface Deps { matchUrl: string; token: () => Promise<string | null>; address: string; guest?: boolean; name?: string; layout?: number; mission?: number }

export class OnchainGame {
  army: Army;
  mirror: (MCell | null)[] = Array(48).fill(null);
  revealed = new Set<number>();
  botSeen = new Map<number, Reveal>();
  moves: Move[] = [];
  token = "";
  botRoot = "";
  botLeaves: string[] = [];
  signature = { r: "", s: "" };
  matchId = 0;
  /** Board and terms, as signed by the server. */
  layout = 0;
  /** 0 Coastline, 1 Rail yard, 2 Enemy command, 3 Extraction, 4 Night storm: which rules the contract replays the game with. */
  mission = 0;
  bot = 0;
  /** The match server's move limit, once it has said it. Until then the table cannot count down. */
  moveLimit: number | null = null;

  constructor(private readonly d: Deps, ranks: number[], readonly ranked = false) {
    this.army = { ranks, salts: ranks.map(() => randomSalt()) };
    for (let i = 0; i < PIECES; i++) {
      this.mirror[startTile(1, i)] = { side: 1, rank: ranks[i]!, kills: 0, idx: i };
      this.mirror[startTile(2, i)] = { side: 2, rank: -1, kills: 0, idx: i };
    }
  }

  get playerRoot() { return hx(armyRoot(this.army)); }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown, auth = false): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (auth) {
      const t = await this.d.token();
      if (!t) throw new Error("You are signed out. Sign in again.");
      headers.authorization = `Bearer ${t}`;
    }
    const res = await fetch(this.d.matchUrl + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) throw new Error(json.error ?? `match server answered ${res.status}`);
    return json;
  }

  /** Step 1: commit the army; the server answers with its own signed commitment. */
  async create(): Promise<void> {
    const leaves = this.army.ranks.map((r, i) => leaf(i, r, this.army.salts[i]!));
    const r = await this.call<{ token: string; layout: number; mission?: number; bot: number; botRoot: string; botLeaves: string[]; signature: { r: string; s: string }; moveLimit?: number }>(
      "POST", "/v1/matches", { address: this.d.address, playerRoot: this.playerRoot, playerLeaves: leaves, ranked: this.ranked,
        ...(this.d.layout === undefined ? {} : { layout: this.d.layout }), ...(this.d.mission ? { mission: this.d.mission } : {}), ...(this.d.mission === EXTRACTION ? { vip: vipIndex(this.army.ranks) } : {}), ...(this.d.guest ? { guest: true } : {}), ...(this.d.name ? { name: this.d.name } : {}) }, !this.d.guest,
    );
    if (hx(poseidon(r.botLeaves)) !== hx(r.botRoot)) throw new Error("The server's army commitment does not add up. Do not play this match.");
    this.token = r.token; this.layout = r.layout; this.mission = r.mission ?? 0; this.bot = r.bot; this.botRoot = r.botRoot; this.botLeaves = r.botLeaves; this.signature = r.signature;
    if (typeof r.moveLimit === "number") this.moveLimit = r.moveLimit;
  }

  /** The calldata for start_match. */
  startCalldata(): string[] { return [this.playerRoot, this.botRoot, String(this.layout), String(this.mission), this.ranked ? "1" : "0", String(this.bot), this.signature.r, this.signature.s]; }

  async started(matchId: number): Promise<void> {
    await this.call("POST", `/v1/matches/${this.token}/started`, { matchId });
    this.matchId = matchId;
  }

  /** Your legal moves right now. In Night storm a Scout is grounded on the rainy rounds. */
  legal(): Move[] { return legalMoves(this.mirror as Board, 1, this.layout, raining(this.mission, this.moves.length)); }

  private learn(p: Reveal) {
    if (leaf(p.index, p.rank, p.salt) !== this.botLeaves[p.index]) throw new Error("The server showed an enemy card that does not match its commitment. Do not trust this match.");
    this.botSeen.set(p.index, p);
  }

  private absorb(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === "move") {
        if (e.piece) this.learn(e.piece);
        apply(this.mirror as Board, [e.from, e.to]);
        this.moves.push([e.from, e.to]);
      } else if (e.type === "clash") {
        for (const [tile, p] of [[e.from, e.attacker], [e.to, e.defender]] as const) {
          const cell = this.mirror[tile]!;
          if (cell.side === 2) { this.learn(p); cell.rank = p.rank; }
        }
        apply(this.mirror as Board, [e.from, e.to]);
        this.moves.push([e.from, e.to]);
      }
    }
  }

  private reveal(idx: number): Reveal { return { index: idx, rank: this.army.ranks[idx]!, salt: this.army.salts[idx]! }; }

  /** One move. Reveals the moving piece if the rules require it, and answers the bot's attack if there is one. */
  async step(mv: Move): Promise<Step> {
    const piece = this.mirror[mv[0]]!;
    const dist = Math.abs(Math.floor(mv[1] / COLS) - Math.floor(mv[0] / COLS)) + Math.abs((mv[1] % COLS) - (mv[0] % COLS));
    const needsReveal = !this.revealed.has(piece.idx) && (!!this.mirror[mv[1]] || dist !== 1);
    if (needsReveal) this.revealed.add(piece.idx);
    if (this.mirror[mv[1]]) this.revealed.add(piece.idx);
    const events: GameEvent[] = [];
    let r = await this.call<Step & { pending: { from: number; to: number } | null }>(
      "POST", `/v1/matches/${this.token}/move`, { from: mv[0], to: mv[1], ...(needsReveal ? { reveal: this.reveal(piece.idx) } : {}) },
    );
    this.absorb(r.events); events.push(...r.events);
    if (typeof r.moveLimit === "number") this.moveLimit = r.moveLimit;
    if (r.pending) {
      const target = this.mirror[r.pending.to]!;
      this.revealed.add(target.idx);
      r = await this.call<Step & { pending: null }>("POST", `/v1/matches/${this.token}/reveal`, this.reveal(target.idx));
      this.absorb(r.events); events.push(...r.events);
    }
    return { events, over: r.over, stalled: r.stalled };
  }

  /** "I have no legal move". */
  async pinned(): Promise<Step> {
    const r = await this.call<Step>("POST", `/v1/matches/${this.token}/pinned`, { army: this.army });
    return r;
  }

  /** After the game: the server replays it and signs. Returns the settle_match calldata. */
  async finish(): Promise<{ calldata: string[]; winner: 1 | 2 }> {
    return this.call("POST", `/v1/matches/${this.token}/finish`, { army: this.army });
  }

  /** The player's piece at a tile, or an enemy piece as far as it is known. */
  view(tile: number): { side: 1 | 2; rank: number | null; kills: number } | null {
    const c = this.mirror[tile];
    if (!c) return null;
    return { side: c.side, rank: c.side === 1 || c.rank >= 0 ? c.rank : null, kills: c.kills };
  }
}
