// Ranked match: connects the normal battle table to the on-chain game.
// The table draws a BattleState; this keeps that state in step with what the match server and Starknet say.
import { trackEvent } from "../analytics/index.ts";
import type { BattleEvent, BattleState, Piece, Rank } from "../game/types.ts";
import { resolveClash } from "../game/ranks.ts";
import type { EmbeddedWallet } from "../wallet-sdk/index.ts";
import { GAME_ADDRESS, chainConfig } from "./config.ts";
import { BOMB, GENERAL, HAZARDS, HQ, MARSHAL, MINER, SCOUT, SPY } from "./engine.ts";
import { OnchainGame, type GameEvent, type Reveal } from "./onchain.ts";
import type { Session } from "./session.tsx";
import { confirmed, ensureSession, openWallet, startedMatchId } from "./wallet.ts";
import { humanError } from "../errors.ts";

const RANK: Record<number, Rank> = { [HQ]: "flag", [SPY]: "spy", [SCOUT]: "scout", [MINER]: "miner", [GENERAL]: "general", [MARSHAL]: "marshal", [BOMB]: "bomb" };
const CODE: Record<Rank, number> = { flag: HQ, spy: SPY, scout: SCOUT, miner: MINER, general: GENERAL, marshal: MARSHAL, bomb: BOMB };

const friendly = (e: unknown): Error => new Error(humanError(e), { cause: e });

export class RankedMatch {
  private game: OnchainGame | null = null;
  private wallet: EmbeddedWallet | null = null;
  private fin: { calldata: string[] } | null = null;
  private winner: 1 | 2 = 2;
  private left = false; // the player walked away, possibly while the match was still starting

  constructor(private readonly session: Session) {}

  /** Deploy pressed: wallet, session key, army commitment, start_match. */
  async start(s: BattleState, step: (text: string) => void): Promise<void> {
    try {
      const id = this.session.identity();
      if (!id) throw new Error("You are signed out. Sign in with Google first.");
      step("Preparing your account…");
      const wallet = (this.wallet = await openWallet(id));
      step("Securing your session…");
      await ensureSession(wallet);
      const ranks = s.board.slice(32, 48).map((p) => CODE[p!.t]);
      const game = new OnchainGame({ matchUrl: chainConfig().matchUrl, token: this.session.accessToken, address: id.address }, ranks);
      step("Securing your army…");
      await game.create();
      step("Sending your match to the game network…");
      const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "start_match", calldata: game.startCalldata() }]);
      step("Waiting for the game network to confirm…");
      await game.started(startedMatchId(await confirmed(tx.transactionHash)));
      this.game = game;
      s.hazards = [...HAZARDS]; // the contract's blocked squares
      s.board.forEach((p) => { if (p && p.side === 0) p.unknown = true; });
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
      if (r.over) {
        this.winner = r.over.winner;
        s.over = r.over.winner === 1 ? "victory" : "defeat";
      } else if (r.stalled) {
        throw new Error("Move limit reached. This game cannot be settled.");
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
    this.game!.mirror.forEach((c, i) => {
      s.board[i] = c && {
        id: `${c.side}-${c.idx}`, t: RANK[c.rank] ?? "scout", side: c.side === 1 ? 1 : 0,
        k: c.kills, seen: false, moved: false, unknown: c.rank < 0,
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
