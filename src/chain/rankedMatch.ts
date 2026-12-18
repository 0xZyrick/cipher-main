// Onchain match, ranked or unranked: connects the normal battle table to the on-chain game.
// The table draws a BattleState; this keeps that state in step with what the match server and Starknet say.
import { trackEvent } from "../analytics/index.ts";
import type { BattleEvent, BattleState, Piece, Rank } from "../game/types.ts";
import { resolveClash } from "../game/ranks.ts";
import type { EmbeddedWallet } from "../wallet-sdk/index.ts";
import { GAME_ADDRESS, chainConfig } from "./config.ts";
import { BOMB, ENEMYCOMMAND, EXTRACTION, GENERAL, HQ, LAYOUTS, MARSHAL, MINER, NIGHTSTORM, RAILYARD, SCOUT, SPY, vipIndex } from "./engine.ts";
import { OnchainGame, type GameEvent, type Reveal } from "./onchain.ts";
import type { Session } from "./session.tsx";
import { confirmed, ensureSession, openWallet, startedMatchId } from "./wallet.ts";
import { MoveLimitError, safeError } from "../errors.ts";
import { guestIdentity, markGuestPlayed } from "./guest.ts";
import { MISSIONS, missionByNum } from "../game/missions.ts";
import type { MissionId } from "../game/types.ts";

/** The board for unranked Coastline battles: the two lakes. */
const COASTLINE_LAYOUT = 1;
export type ChainMission = "coastline" | "railyard" | "enemycommand" | "extraction" | "nightstorm";
/** The contract's number for each mission, the same as the front end's MissionId order. */
const MISSION_ID: Record<ChainMission, number> = { coastline: 0, railyard: RAILYARD, enemycommand: ENEMYCOMMAND, extraction: EXTRACTION, nightstorm: NIGHTSTORM };
export interface MatchOptions { ranked: boolean; guest?: boolean; name?: string; mission?: ChainMission }

const RANK: Record<number, Rank> = { [HQ]: "flag", [SPY]: "spy", [SCOUT]: "scout", [MINER]: "miner", [GENERAL]: "general", [MARSHAL]: "marshal", [BOMB]: "bomb" };
const CODE: Record<Rank, number> = { flag: HQ, spy: SPY, scout: SCOUT, miner: MINER, general: GENERAL, marshal: MARSHAL, bomb: BOMB };

/** The server's own words never reach the screen: each failure gets a sentence of ours. */
const friendly = (e: unknown): Error => (e instanceof MoveLimitError ? e : new Error(safeError(e), { cause: e }));

export class RankedMatch {
  private game: OnchainGame | null = null;
  private wallet: EmbeddedWallet | null = null;
  private fin: { calldata: string[] } | null = null;
  private winner: 1 | 2 = 2;
  private left = false; // the player walked away, possibly while the match was still starting

  constructor(private readonly session: Session, readonly options: MatchOptions = { ranked: true }) {}

  /** The battleground the match server drew. Known once `start` has resolved. */
  get mission(): MissionId | null {
    return this.game ? missionByNum(this.game.mission) : null;
  }

  /** The match server's move limit, when it has said it. The table counts down from it. */
  get limit(): number | null {
    return this.game?.moveLimit ?? null;
  }

  /** Deploy pressed: wallet, session key, army commitment, start_match. */
  async start(s: BattleState, step: (text: string) => void): Promise<void> {
    try {
      const { ranked, guest, name, mission } = this.options;
      const missionId = mission ? MISSION_ID[mission] : 0;
      const id = guest ? guestIdentity() : this.session.identity();
      if (!id) throw new Error("You are signed out. Sign in with Google first.");
      step("Preparing your account…");
      const wallet = (this.wallet = await openWallet(id));
      step("Securing your session…");
      await ensureSession(wallet);
      const ranks = s.board.slice(32, 48).map((p) => CODE[p!.t]);
      const game = new OnchainGame({ matchUrl: chainConfig().matchUrl, token: this.session.accessToken, address: id.address, guest, name, ...(ranked || missionId ? {} : { layout: COASTLINE_LAYOUT }), ...(missionId ? { mission: missionId } : {}) }, ranks, ranked);
      step("Securing your army…");
      await game.create();
      step("Sending your match to the game network…");
      const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "start_match", calldata: game.startCalldata() }]);
      step("Waiting for the game network to confirm…");
      await game.started(startedMatchId(await confirmed(tx.transactionHash)));
      this.game = game;
      // the server may say how long the match lasts: the table counts down from it
      if (game.moveLimit) s.limit = game.moveLimit;
      if (guest) markGuestPlayed();
      // The server names the battleground: a ranked match is drawn by it, so the table follows what it says
      const drawn = missionByNum(game.mission);
      s.mission = drawn;
      s.profile = MISSIONS[drawn].profile;
      s.hazards = [...LAYOUTS[game.layout]!]; // the contract's blocked squares
      s.board.forEach((p) => { if (p && p.side === 0) { p.unknown = true; p.depot = false; } });
      if (game.mission === EXTRACTION) {
        // the contract's General to escort is the first General of the army you just committed
        s.board.forEach((p) => { if (p) p.vip = false; });
        const vip = s.board[32 + vipIndex(ranks)];
        if (vip) vip.vip = true;
      }
      trackEvent("onchain_match_start");
      if (this.left) await this.abandon();
    } catch (e) { console.error("Could not start the ranked match", e); throw friendly(e); }
  }

  /** One of your moves and the enemy's reply, applied to the table state and returned for animation. */
  async play(s: BattleState, from: number, to: number): Promise<BattleEvent[]> {
    const game = this.game!;
    try {
      let r = await game.step([from, to]);
      const out = r.events.flatMap((e) => this.apply(s, e));
      if (!r.over && !r.stalled && game.legal().length === 0) {
        const p = await game.pinned();
        out.push(...p.events.flatMap((e) => this.apply(s, e)));
        r = p;
      }
      s.turns += 1;
      if (game.moveLimit && s.limit !== game.moveLimit) s.limit = game.moveLimit;
      // Night storm: rain on rounds 2 and 3 of every 4, the same count the contract uses
      const rain = s.mission === "nightstorm" && s.turns % 4 >= 2;
      if (rain !== s.rain) { s.rain = rain; out.push({ type: "rain", raining: rain }); }
      if (r.over) {
        this.winner = r.over.winner;
        s.over = r.over.winner === 1 ? "victory" : "defeat";
        if (r.over.reason) s.overReason = r.over.reason;
      } else if (r.stalled) {
        // the referee's whistle: the match is over and cannot be recorded
        throw new MoveLimitError();
      }
      return out;
    } catch (e) {
      this.resync(s);
      console.error("Could not complete the ranked move", e);
      throw friendly(e);
    }
  }

  private show(p: Piece, r: Reveal) {
    p.t = RANK[r.rank]!;
    p.unknown = false;
    p.seen = true;
  }

  private apply(s: BattleState, e: GameEvent): BattleEvent[] {
    if (e.type === "hold") {
      // Rail yard: the server scored the tower, so the table shows its count
      s.control[e.by === 1 ? 1 : 0] = e.control;
      return [{ type: "hold", side: e.by === 1 ? 1 : 0 }];
    }
    if (e.type === "wreck") {
      // Enemy command: the server counts depots wrecked, and the table shows its count
      s.depotsWrecked = e.wrecked;
      return [];
    }
    if (e.type !== "move" && e.type !== "clash") return [];
    const a = s.board[e.from]!;
    const side = e.by === 1 ? 1 : 0;
    s.last = [e.from, e.to];
    s.lastBy = side;
    s.board[e.from] = null;
    if (e.type === "move") {
      if (e.piece) this.show(a, e.piece);
      s.board[e.to] = a;
      return [{ type: "move", from: e.from, to: e.to, side }];
    }
    const d = s.board[e.to]!;
    this.show(a, e.attacker);
    this.show(d, e.defender);
    const msg = resolveClash(a, d).msg; // same rules as the contract; the server's result is what counts
    if (e.result !== "both") (e.result === "a" ? a : d).k += 1;
    s.board[e.to] = e.result === "a" ? a : e.result === "d" ? d : null;
    if (e.result !== "d") s.lost.push(d);
    if (e.result !== "a") s.lost.push(a);
    if (s.lost.some((p) => p.side === 1 && (p.t === "marshal" || p.t === "general"))) s.officersLost = true;
    return [{ type: "clash", from: e.from, to: e.to, attacker: a, defender: d, result: e.result, msg }];
  }

  /** After a failed request, rebuild the table from the game's own copy. */
  private resync(s: BattleState) {
    // Extraction: the General to escort is the first General of the committed army
    const vipIdx = this.game!.mission === EXTRACTION ? vipIndex(this.game!.army.ranks) : -1;
    this.game!.mirror.forEach((c, i) => {
      s.board[i] = c && {
        id: `${c.side}-${c.idx}`, t: RANK[c.rank] ?? "scout", side: c.side === 1 ? 1 : 0,
        k: c.kills, seen: false, moved: false, unknown: c.rank < 0,
        ...(c.side === 1 && c.idx === vipIdx ? { vip: true } : {}),
      };
    });
  }

  /** The server signs the finished game and one transaction records it. Safe to retry. */
  async settle(): Promise<string> {
    try {
      this.fin ??= await this.game!.finish();
      const tx = await this.wallet!.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "settle_match", calldata: this.fin.calldata }]);
      await confirmed(tx.transactionHash);
      trackEvent("onchain_match_end", { victory: this.winner === 1 });
      return tx.transactionHash;
    } catch (e) { console.error("Could not settle the ranked match", e); throw friendly(e); }
  }

  /** Forfeit or exit: recorded as a loss. */
  async abandon(): Promise<string | undefined> {
    this.left = true;
    if (!this.game || !this.wallet) return undefined;
    try {
      const tx = await this.wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "abandon_match", calldata: [String(this.game.matchId)] }]);
      await confirmed(tx.transactionHash);
      trackEvent("onchain_match_end", { victory: false, reason: "retreat" });
      return tx.transactionHash;
    } catch (e) { console.error("Could not record the forfeit", e); throw friendly(e); }
  }
}
