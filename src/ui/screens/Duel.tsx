// Multiplayer: two real players, one on-chain match. Lobby -> deploy -> (wait for an opponent) -> play -> settle.
// The screen always says which of the five steps it is on, and every step explains itself in one line.
// The game rules and the signed-move protocol live in chain/duel.ts; this screen only draws them and sends the
// transactions. No wallet popups: a session key signs, the gateway pays the fee.
import { useEffect, useReducer, useRef, useState } from "react";
import { BannerArt, Brass, CardFace, Flares, LoadingStatus, Plate, Sheet } from "../components.tsx";
import { ConfirmModal, IconBtn } from "../hud.tsx";
import { CollectibleMoment } from "../Collectible.tsx";
import { useCardDrag } from "../drag.ts";
import { cardImg } from "../skin.ts";
import { useSession } from "../../chain/session.tsx";
import { GAME_ADDRESS, txLink } from "../../chain/config.ts";
import { confirmed, ensureSession, openWallet } from "../../chain/wallet.ts";
import { BOMB, GENERAL, HQ, LAYOUTS, MARSHAL, MINER, SCOUT, SPY, onBackRow, startTile } from "../../chain/engine.ts";
import {
  DuelGame, DUEL_MISSIONS, DUEL_STATUS, RANKED_LAYOUT, inviteOf, newInviteSecret, other, type ChainDuel, type Side, type Terms,
} from "../../chain/duel.ts";
import {
  chainId, chainNow, createdDuelId, currentDuelId, forgetDuel, httpRelay, inviteFromHash, inviteLink, loadDuel, openDuels, readDuel, saveDuel, type OpenDuel,
} from "../../chain/duelChain.ts";
import { safeError } from "../../errors.ts";
import { MISSIONS } from "../../game/missions.ts";
import type { EmbeddedWallet } from "../../wallet-sdk/index.ts";
import type { Achievement } from "../../campaign/achievements.ts";
import type { MissionId } from "../../game/types.ts";
import type { Piece, Rank } from "../../game/types.ts";

type Phase = "lobby" | "deploy" | "working" | "waiting" | "play" | "settling" | "done" | "error";
interface DuelResult { won: boolean | null; tx: string | null; note: string }
const CARD: Record<number, Rank> = { [HQ]: "flag", [SPY]: "spy", [SCOUT]: "scout", [MINER]: "miner", [GENERAL]: "general", [MARSHAL]: "marshal", [BOMB]: "bomb" };
const mk = (t: Rank, side: 0 | 1, k: number, i: number): Piece => ({ id: String(i), t, side, k, seen: true, moved: false });
/** The five steps, named on the bar at the top of the screen. */
const STEPS = ["Lobby", "Deploy", "Opponent", "Battle", "Result"];
/** Battlegrounds a friendly duel can be played on: the ones with rules that treat both sides alike. */
const BATTLEGROUNDS: { id: number; mission: MissionId }[] = DUEL_MISSIONS.map((id) => ({ id, mission: missionName(id) }));
function missionName(id: number): MissionId {
  return (["coastline", "railyard", "enemycommand", "extraction", "nightstorm"] as const)[id] ?? "coastline";
}
/** The other player is slow after this long, and "Call time" appears. */
const SLOW_MS = 90_000;

interface Plan { side: Side; join?: { id: number; secret: string; duel?: OpenDuel }; terms: Terms; priv: boolean }

function Stepper({ at }: { at: number }) {
  return (
    <ol className="duel-steps" aria-label="Match steps">
      {STEPS.map((s, i) => (
        <li key={s} className={i === at ? "now" : i < at ? "done" : ""} aria-current={i === at ? "step" : undefined}>
          <i>{i < at ? "✓" : i + 1}</i><span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function Duel({ onResult, onExit, collection }: {
  /** Called once when a duel ends, so the match counts towards achievements. Returns the medal to celebrate. */
  onResult?: (won: boolean) => Achievement | null;
  onExit: () => void;
  /** The player's collectibles so far, for the rank track on the medal moment. */
  collection?: string[];
}) {
  const session = useSession();
  const [phase, setPhase] = useState<Phase>("lobby");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [ranks, setRanks] = useState<number[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [open, setOpen] = useState<OpenDuel[] | null>(null);
  const [step, setStep] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ranked, setRanked] = useState(false);
  const [priv, setPriv] = useState(false);
  const [mission, setMission] = useState(0);
  const [result, setResult] = useState<DuelResult | null>(null);
  const [medal, setMedal] = useState<Achievement | null>(null);
  const [slow, setSlow] = useState(false);
  const [resignAsk, setResignAsk] = useState(false);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const gameRef = useRef<DuelGame | null>(null);
  const walletRef = useRef<EmbeddedWallet | null>(null);
  const chainRef = useRef<ChainDuel | null>(null);
  const boardRef = useRef<HTMLElement | null>(null);
  /** The loop watching the relay and the chain; replaced whenever a new one starts. */
  const runJob = useRef<object | null>(null);
  const counted = useRef(false);
  const invite = useRef(inviteFromHash());

  useEffect(() => () => { runJob.current = null; }, []);
  useEffect(() => {
    if (phase !== "lobby") return;
    let dead = false;
    openDuels().then((d) => { if (!dead) setOpen(d); }).catch((e) => { if (!dead) { setOpen([]); console.error("Could not read open duels", e); } });
    return () => { dead = true; };
  }, [phase]);

  /** Anything that goes wrong is said in plain words, never as the service's own message. */
  const fail = (e: unknown) => { console.error("Duel action failed", e); setError(safeError(e)); setPhase("error"); };
  const side: Side = plan?.side ?? 1;
  const g = gameRef.current;
  /** Ends the loop that watches the relay and the chain. */
  const stopRun = () => { runJob.current = null; };
  /** A finished match counts once, whoever reports it first. */
  const countOnce = (won: boolean | null) => {
    if (won === null || counted.current || !onResult) return;
    counted.current = true;
    setMedal(onResult(won));
  };
  /** The duel is over on the chain: show the result at once, and count the match. */
  const finish = (r: DuelResult) => { stopRun(); setResult(r); countOnce(r.won); setPhase("done"); };
  /** The board says we lost, but the winner still has to record it: the banner shows now, the loop keeps watching. */
  const defeatEarly = () => {
    setResult((r) => r ?? { won: false, tx: null, note: "Waiting for the winner to record it…" });
    countOnce(false);
    setPhase("done");
  };

  // ---------- lobby ----------
  const deployFor = (p: Plan) => {
    setPlan(p); setRanks(DuelGame.randomRanks(p.side)); setPick(null); setSel(null); setHint(""); setError(null); setPhase("deploy");
  };
  const newDuel = () => {
    const terms: Terms = { layout: ranked ? RANKED_LAYOUT : 1, mission: ranked ? 0 : mission, ranked, ratingGap: ranked ? 200 : 0 };
    deployFor({ side: 2, terms, priv });
  };
  const joinOpen = (d: OpenDuel) => deployFor({ side: 1, join: { id: d.id, secret: "0x0", duel: d }, terms: { layout: d.layout, mission: d.mission, ranked: d.ranked, ratingGap: d.ratingGap }, priv: false });
  const joinInvite = async () => {
    const inv = invite.current!;
    try {
      const d = await readDuel(inv.id);
      deployFor({ side: 1, join: { id: inv.id, secret: inv.secret }, terms: { layout: d.layout, mission: d.mission, ranked: d.ranked, ratingGap: 0 }, priv: true });
    } catch (e) { fail(e); }
  };
  const backToLobby = () => { setPhase("lobby"); setPlan(null); setHint(""); };

  // ---------- deploy: tap two of your cards to swap them, or drag one onto another ----------
  const idxAt = (display: number) => (side === 1 ? display - 32 : 47 - display);
  const swap = (a: number, b: number) => {
    if (a === b || a < 0 || b < 0 || a >= ranks.length || b >= ranks.length) return;
    const next = [...ranks];
    [next[a], next[b]] = [next[b]!, next[a]!];
    if (!onBackRow(side, startTile(side, next.indexOf(HQ)))) { setHint("HQ stays on the back row"); return; }
    setRanks(next); setPick(null); setHint("");
  };
  const tapDeploy = (display: number) => {
    if (display < 32) return;
    const idx = idxAt(display);
    if (pick === null) { setPick(idx); setHint("Now tap the card to swap it with."); return; }
    if (pick === idx) { setPick(null); setHint(""); return; }
    swap(pick, idx);
  };

  // ---------- start: wallet, session, commitment, create_duel or join_duel ----------
  const begin = async () => {
    const id = session.identity();
    if (!id) return fail(new Error("You are signed out. Sign in again."));
    if (!plan) return;
    setPhase("working"); setError(null);
    try {
      setStep("Loading gameplay…");
      const wallet = await openWallet(id);
      walletRef.current = wallet;
      setStep("Loading gameplay… this can take a minute the first time.");
      await ensureSession(wallet);
      const { army, key } = DuelGame.prepare(ranks, plan.side);
      const relay = httpRelay();
      let duelId: number;
      let secret = "";
      if (plan.join) {
        duelId = plan.join.id;
        setStep("Joining the duel…");
        const probe = new DuelGame(duelId, 1, army, key, plan.terms, relay);
        const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "join_duel", calldata: DuelGame.joinCalldata(duelId, probe.root, key.pub, plan.join.secret) }]);
        await confirmed(tx.transactionHash);
        gameRef.current = probe;
      } else {
        secret = plan.priv ? newInviteSecret() : "0x0";
        const created = new DuelGame(0, 2, army, key, plan.terms, relay);
        setStep("Setting up your match…");
        const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "create_duel", calldata: DuelGame.createCalldata(created.root, key.pub, plan.terms, plan.priv ? inviteOf(secret) : "0x0") }]);
        duelId = createdDuelId(await confirmed(tx.transactionHash));
        // the id is known only now: rebuild the game under it
        gameRef.current = new DuelGame(duelId, 2, army, key, plan.terms, relay);
        if (plan.priv) setLink(inviteLink(duelId, secret));
      }
      saveDuel(gameRef.current!.toSave());
      setPhase("waiting");
      void run(duelId);
    } catch (e) { fail(e); }
  };

  /** Resume after a refresh. */
  const resume = async () => {
    const id = currentDuelId();
    const saved = id ? loadDuel(id) : null;
    const me = session.identity();
    if (!id || !saved || !me) return;
    setPhase("working"); setStep("Rejoining your duel…");
    try {
      walletRef.current = await openWallet(me);
      await ensureSession(walletRef.current);
      gameRef.current = DuelGame.fromSave(saved, httpRelay());
      setPlan({ side: saved.side, terms: saved.terms, priv: false });
      setPhase("waiting");
      void run(id);
    } catch (e) { fail(e); }
  };

  // ---------- the loop: wait for the opponent, then play ----------
  const run = async (duelId: number) => {
    const job = {};
    runJob.current = job;
    /** False once this loop has been replaced, or the screen has closed. */
    const alive = () => runJob.current === job;
    const game = gameRef.current!;
    const cid = await chainId();
    try {
      // 1. wait until someone has joined
      for (;;) {
        if (!alive()) return;
        const d = await readDuel(duelId);
        if (d.status >= DUEL_STATUS.creatorWon) { finishFromChain(d); return; }
        if (d.status === DUEL_STATUS.active) { chainRef.current = d; break; }
        await new Promise((r) => setTimeout(r, 4000));
      }
      if (!alive()) return;
      game.begin({ chainId: cid, game: GAME_ADDRESS }, chainRef.current!);
      await game.hello();
      if (!alive()) return;
      setPhase("play"); setHint(game.side === 1 ? "Your move. Pick one of your cards." : "Waiting for the first move"); bump();
      let lastChain = 0;
      // 2. play
      while (alive()) {
        const changed = await game.sync(game.over ? 3 : 12);
        if (changed) { saveDuel(game.toSave()); bump(); }
        if (game.trouble) setHint(game.trouble);
        setSlow(!game.over && !game.myTurn && !game.awaiting ? Date.now() - game.lastMoveAt > SLOW_MS : game.awaiting ? Date.now() - game.lastMoveAt > SLOW_MS : false);
        if (game.over) { if (await conclude(game, duelId)) return; }
        else if (Date.now() - lastChain > 10_000) { lastChain = Date.now(); if (await watchClock(game, duelId)) return; }
      }
    } catch (e) { if (alive()) fail(e); }
  };

  /** The chain can end a duel without us: a resignation, a timeout. And a clock may be running against me. Returns true when finished. */
  const watchClock = async (game: DuelGame, duelId: number): Promise<boolean> => {
    const d = await readDuel(duelId);
    chainRef.current = d;
    if (d.status >= DUEL_STATUS.creatorWon) { finishFromChain(d); return true; }
    if (d.waitingOn === game.side) {
      // someone has called time on me: answer with the move I have signed, or make one now
      setHint("The other player called time. Answering…");
      let cd = game.answerCalldata(d.anchorN, d.demand);
      if (!cd && game.myTurn) {
        const legal = game.legal();
        if (legal.length) { await game.move(legal[0]!); cd = game.answerCalldata(d.anchorN, d.demand); }
      }
      if (cd) { await send("answer_duel", cd); setHint("Answered. Play on."); }
    } else if (d.waitingOn === other(game.side) && (await chainNow()) > d.clockEnd) {
      await send("claim_duel_timeout", [String(duelId)]);
    }
    return false;
  };

  const send = async (entrypoint: string, calldata: string[]) => {
    const tx = await walletRef.current!.execute([{ contractAddress: GAME_ADDRESS, entrypoint, calldata }]);
    await confirmed(tx.transactionHash);
    return tx.transactionHash;
  };

  const finishFromChain = (d: ChainDuel) => {
    const mine = plan?.side ?? gameRef.current!.side;
    const won = d.status === DUEL_STATUS.voided ? null : (d.status === DUEL_STATUS.joinerWon) === (mine === 1);
    forgetDuel(gameRef.current!.id);
    finish({ won, tx: null, note: won === null ? "The duel was voided. No rating changed." : "Recorded on Starknet." });
  };

  /** The game is over on the board. The winner records it; the loser has already shown their army. Returns true when done. */
  const conclude = async (game: DuelGame, duelId: number): Promise<boolean> => {
    const d = await readDuel(duelId);
    if (d.status >= DUEL_STATUS.creatorWon) { finishFromChain(d); return true; }
    if (game.over!.winner !== game.side) { defeatEarly(); setHint("You lost. Waiting for the winner to record it…"); return false; }
    setPhase("settling");
    try {
      // give the loser a moment to show their army, then settle with it
      for (let i = 0; i < 6 && !game.theirArmy; i++) await game.sync(3);
      let tx: string;
      if (game.theirArmy) {
        setStep("Recording your win…");
        tx = await send("settle_duel", game.settleCalldata()!);
      } else {
        setStep("Your opponent has not shown their army yet. Submitting the result; they have an hour to answer, or they lose…");
        tx = await send("submit_duel_result", game.submitCalldata());
      }
      const after = await readDuel(duelId);
      if (after.status >= DUEL_STATUS.creatorWon) { forgetDuel(duelId); finish({ won: (after.status === DUEL_STATUS.joinerWon) === (game.side === 1), tx, note: "Recorded on Starknet." }); }
      else finish({ won: null, tx, note: "Submitted. If your opponent does not answer within the hour, you win the duel. Come back and tap Claim." });
      return true;
    } catch (e) { fail(e); return true; }
  };

  // ---------- play ----------
  const legal = phase === "play" && g && !busy ? g.legal() : [];
  const targets = sel !== null ? legal.filter(([f]) => f === sel).map(([, t]) => t) : [];
  const toTile = (display: number) => (side === 2 ? 47 - display : display);
  /** Your card on a square of the screen: its rank, or null when there is none of yours there. */
  const myRankAt = (display: number): number | null => {
    if (phase === "deploy") return ranks[idxAt(display)] ?? null;
    const cell = g?.mirror[toTile(display)];
    return cell && cell.side === side ? g.army.ranks[cell.idx]! : null;
  };
  const faceAt = (display: number) => { const r = myRankAt(display); return r === null ? null : cardImg(CARD[r]!); };

  const doMove = async (from: number, to: number) => {
    if (!g || busy || phase !== "play") return;
    setBusy(true); setSel(null); setHint("Waiting for the other player…");
    try { await g.move([from, to]); saveDuel(g.toSave()); } catch (e) { setHint(safeError(e)); } finally { setBusy(false); bump(); }
  };
  const tapBattle = (tile: number) => {
    if (!g || busy || phase !== "play") return;
    if (sel !== null && legal.some(([f, t]) => f === sel && t === tile)) { void doMove(sel, tile); return; }
    if (g.view(tile)?.side === side && legal.some(([f]) => f === tile)) { setSel(tile); setHint("Now tap the square to move to."); return; }
    if (sel !== null) { setSel(null); setHint("That square is out of reach. Pick another."); }
  };

  /** Touch and pen: drag a card onto a square. The mouse keeps tap-to-select. */
  const drag = useCardDrag({
    board: boardRef,
    can: (d) => phase === "play" && !busy && myRankAt(d) !== null && legal.some(([f]) => f === toTile(d)),
    image: faceAt,
    accept: (a, b) => legal.some(([f, t]) => f === toTile(a) && t === toTile(b)),
    onDrop: (a, b) => void doMove(toTile(a), toTile(b)),
    onReject: () => setHint("That square is out of reach. Pick another."),
    onTap: (d) => tapBattle(toTile(d)),
  });
  const deployDrag = useCardDrag({
    board: boardRef,
    can: (d) => phase === "deploy" && d >= 32,
    image: (d) => { const r = ranks[idxAt(d)] ?? SCOUT; return cardImg(CARD[r]!); },
    accept: () => true,
    onDrop: (a, b) => swap(idxAt(a), idxAt(b)),
    onReject: () => undefined,
    onTap: tapDeploy,
  });
  const inDeploy = phase === "deploy" || phase === "working";
  const handlers = inDeploy ? deployDrag.handlers : drag.handlers;
  const swallowed = () => (inDeploy ? deployDrag.swallowed() : drag.swallowed());

  const callTime = async () => {
    if (!g) return;
    setBusy(true); setHint("Calling time…");
    try { await send("challenge_duel", g.challengeCalldata()); setHint("The clock is running on your opponent."); setSlow(false); }
    catch (e) { setHint(safeError(e)); } finally { setBusy(false); }
  };
  const resign = async () => {
    setResignAsk(false);
    if (!g) return;
    setBusy(true);
    try { const tx = await send("resign_duel", [String(g.id)]); forgetDuel(g.id); finish({ won: false, tx, note: "You resigned." }); }
    catch (e) { setHint(safeError(e)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!g) return onExit();
    try { await send("cancel_duel", [String(g.id)]); } catch (e) { console.error("Could not cancel", e); }
    stopRun(); forgetDuel(g.id); onExit();
  };
  /** The cross at the top: out of the screen, or out of the match. A match in progress is resigned. */
  const quit = () => { if (phase === "play" || phase === "settling") setResignAsk(true); else if (phase === "waiting") void cancel(); else onExit(); };
  const backToLobbyFromResult = () => {
    stopRun();
    // a defeat the winner has not recorded yet: the winner closes it, so this copy is not kept
    if (g && result && result.won !== null && !result.tx) forgetDuel(g.id);
    gameRef.current = null; setResult(null); setMedal(null); setPlan(null); setLink(null); setCopied(false); setPhase("lobby");
  };

  // ---------- render ----------
  const cells = Array.from({ length: 48 }, (_, i) => i);
  const terms = plan?.terms ?? g?.terms;
  const battleground = terms ? BATTLEGROUNDS.find((b) => b.id === terms.mission)?.mission ?? "coastline" : "coastline";
  const stepNo =
    phase === "lobby" ? 0
    : phase === "deploy" || phase === "working" ? 1
    : phase === "waiting" ? 2
    : phase === "play" || phase === "settling" ? 3
    : phase === "done" ? 4
    : g ? 3 : 0;
  const showBoard = phase !== "lobby" && !(phase === "error" && !g);
  const savedId = currentDuelId();

  const board = (
    <div
      className="board-wrap table-board duel-board"
      onPointerDown={(ev) => { handlers.onPointerDown(ev); }}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
    >
      <section id="board" ref={boardRef} aria-label="Battlefield">
        {cells.map((d) => {
          const tile = toTile(d);
          const hazard = LAYOUTS[terms?.layout ?? 1]!.has(tile);
          let p: Piece | null = null; let show = false; let k = 0;
          if (inDeploy || phase === "waiting") {
            if (d >= 32) { p = mk(CARD[ranks[idxAt(d)] ?? g?.army.ranks[idxAt(d)] ?? SCOUT]!, 1, 0, d); show = true; }
            else if (d < 16) p = mk("scout", 0, 0, d);
          } else {
            const v = g?.view(tile);
            if (v) { k = v.kills; if (v.rank !== null) { p = mk(CARD[v.rank]!, v.side === side ? 1 : 0, k, d); show = true; } else p = mk("scout", 0, 0, d); }
          }
          const last = g && g.moves.length ? g.moves[g.moves.length - 1]! : null;
          const picked = inDeploy ? pick !== null && d === (side === 1 ? 32 + pick : 47 - pick) : tile === sel;
          const cls = ["c", hazard ? "hz hz-crate" : "", p ? "p" + (p.side === 1 ? " mine" : "") : "",
            picked ? " sel" : "", last?.includes(tile) ? " last" : "", targets.includes(tile) ? (p ? " hit" : "go") : "", p && k ? "vet" : ""].filter(Boolean).join(" ");
          return (
            <CardFace key={d} p={hazard ? null : p} show={show} className={cls} dataK={p && k ? "▲".repeat(Math.min(k, 3)) : undefined}
              ariaLabel={p ? (show ? "Card" : "Hidden enemy card") : hazard ? "Blocked" : "Empty"}
              onClick={() => { if (phase === "done" || busy || swallowed()) return; if (phase === "deploy") tapDeploy(d); else if (phase === "play") tapBattle(tile); }} />
          );
        })}
      </section>
    </div>
  );

  const myTurn = phase === "play" && !!g?.myTurn;
  const actionSheet =
    phase === "deploy" ? (
      <Sheet className="duel-sheet">
        <span className="duel-step">Step 2 of 5 · Deploy</span>
        <h3>Set your line</h3>
        <p>Tap two cards to swap them, or drag one onto another. Your HQ stays on the back row.</p>
        <div className="duel-terms"><span>{plan?.terms.ranked ? "Ranked" : "Friendly"}</span><span>{MISSIONS[battleground].name}</span><span>{plan?.join ? "Joining" : "Hosting"}</span></div>
        <div className="actions-col">
          <Brass kind="big" onClick={() => void begin()}>{plan?.join ? "Confirm and join" : "Confirm and open"}</Brass>
          <Brass onClick={() => { setRanks(DuelGame.randomRanks(side)); setPick(null); setHint(""); }}>Shuffle again</Brass>
          <Brass kind="alt" onClick={backToLobby}>Back</Brass>
        </div>
      </Sheet>
    ) : phase === "working" ? (
      <Sheet className="duel-sheet"><LoadingStatus label={step || "Working…"} /></Sheet>
    ) : phase === "waiting" ? (
      <Sheet className="duel-sheet">
        <span className="duel-step">Step 3 of 5 · Opponent</span>
        <h3>Waiting for an opponent</h3>
        <p>Your army is committed. The battle starts the moment someone joins, so keep this screen open.</p>
        {link && (
          <div className="duel-link">
            <button className="duel-copy" onClick={() => { void navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? "Copied" : "Copy invite link"}</button>
            <small>{link}</small>
          </div>
        )}
        <div className="actions-col"><Brass onClick={() => void cancel()}>Cancel duel</Brass></div>
      </Sheet>
    ) : phase === "play" || phase === "settling" ? (
      <Sheet className="duel-sheet">
        <span className="duel-step">Step {phase === "play" ? "4" : "5"} of 5 · {phase === "play" ? "Battle" : "Result"}</span>
        <h3>{phase === "play" ? (g?.over ? "Battle over" : myTurn ? "Your turn" : "Their turn") : "Recording the result"}</h3>
        {phase === "settling" && <LoadingStatus label={step || "Recording…"} />}
        {g && g.terms.mission === 1 && phase === "play" && <div className="duel-terms"><span>Tower: you <b>{g.control[g.side]}</b></span><span>them <b>{g.control[other(g.side)]}</b></span><span>5 wins it</span></div>}
        {g && phase === "play" && <div className="duel-terms"><span>Moves <b>{g.moves.length}</b></span><span>Duel <b>#{g.id}</b></span></div>}
        {phase === "play" && (
          <div className="actions-col">
            {slow && <Brass kind="big" disabled={busy} onClick={() => void callTime()}>Call time</Brass>}
            <Brass disabled={busy} onClick={() => setResignAsk(true)}>Resign</Brass>
          </div>
        )}
      </Sheet>
    ) : null;

  return (
    <div className={`screen wide table-battle cmd duel-screen ${showBoard ? "in-play" : "in-lobby"}`} id="battle-screen">
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      <div className="hud-top">
        <div />
        <div className="hud-right"><IconBtn label="Leave multiplayer" icon="exit" danger onClick={quit} /></div>
      </div>
      <Stepper at={stepNo} />
      {!showBoard ? (
        <main className="duel-lobby">
          <h1>Play a friend</h1>
          <p className="duel-sub">Two commanders, one board. Every move is signed by both of you, and Starknet settles the winner.</p>
          {phase === "error" && error ? (
            <Sheet className="duel-sheet duel-error" role="alert">
              <h3>That did not work</h3>
              <p>{error}</p>
              <div className="actions-col"><Brass kind="big" onClick={backToLobby}>Back to the lobby</Brass><Brass kind="alt" onClick={onExit}>Main menu</Brass></div>
            </Sheet>
          ) : (
            <div className="duel-cols">
              <Sheet className="duel-card">
                <h3>Set up a match</h3>
                <div className="duel-modes" role="radiogroup" aria-label="Match type">
                  <button className={!ranked ? "on" : ""} onClick={() => { setRanked(false); setPriv(false); }}>Friendly</button>
                  <button className={ranked ? "on" : ""} onClick={() => { setRanked(true); setPriv(false); }}>Ranked</button>
                </div>
                <div className="duel-field">
                  <span>Battleground</span>
                  <div className="duel-missions">
                    {BATTLEGROUNDS.map((b) => (
                      <button key={b.id} disabled={ranked} className={!ranked && b.id === mission ? "on" : ""} onClick={() => setMission(b.id)}>{MISSIONS[b.mission].name}</button>
                    ))}
                  </div>
                  {ranked && <small>Ranked duels are always fought on the Coastline and move your rating.</small>}
                </div>
                <label className="duel-check"><input type="checkbox" checked={priv} disabled={ranked} onChange={(e) => setPriv(e.target.checked)} /> Private: only someone you send the link</label>
                <Brass kind="big" onClick={newDuel}>Set your line &rsaquo;</Brass>
                <small>You arrange your cards first; the match opens when you confirm.</small>
              </Sheet>
              <Sheet className="duel-card">
                <h3>Join a match</h3>
                {invite.current && (
                  <div className="duel-invite">
                    <p>You opened an invite link to duel #{invite.current.id}.</p>
                    <Brass kind="big" onClick={() => void joinInvite()}>Accept the invite</Brass>
                  </div>
                )}
                {savedId && loadDuel(savedId) && <div className="duel-invite"><p>You have a duel in progress.</p><Brass onClick={() => void resume()}>Resume duel #{savedId}</Brass></div>}
                <p className="duel-list-title">Open challenges</p>
                {open === null && <LoadingStatus label="Looking for open challenges…" />}
                {open?.length === 0 && <p className="duel-empty">Nobody is waiting right now. Set up a match and send the link, or wait for someone to join.</p>}
                <ul className="duel-open-list">
                  {open?.map((d) => (
                    <li key={d.id}>
                      <span className="duel-open-who">#{d.id} · {d.ranked ? "Ranked" : "Friendly"}</span>
                      <span className="duel-open-what">{MISSIONS[BATTLEGROUNDS.find((b) => b.id === d.mission)?.mission ?? "coastline"].name} · rating {d.creatorRating}</span>
                      <Brass kind="alt" onClick={() => joinOpen(d)}>Join</Brass>
                    </li>
                  ))}
                </ul>
              </Sheet>
            </div>
          )}
          <p className="duel-how">How it works: both armies are sealed on Starknet before the battle. Each move is signed by both players, and the contract replays the game to record the winner. If your opponent goes quiet, Call time lets the chain decide.</p>
          <Brass kind="alt" onClick={onExit}>Main menu</Brass>
        </main>
      ) : (
        <>
          <aside className="duel-side">
            <Sheet className="duel-chip">
              <h3>{g && g.id > 0 ? `Duel #${g.id}` : plan?.join ? "Joining a duel" : "New duel"}</h3>
              <div className="duel-terms"><span>{terms?.ranked ? "Ranked" : "Friendly"}</span><span>{MISSIONS[battleground].name}</span></div>
            </Sheet>
            {actionSheet}
            {phase === "error" && (
              <Sheet className="duel-sheet duel-error" role="alert">
                <h3>That did not work</h3>
                <p>{error}</p>
                <div className="actions-col">
                  {g && g.id > 0 && !g.over && <Brass kind="big" onClick={() => { setError(null); setPhase("waiting"); void run(g.id); }}>Try again</Brass>}
                  <Brass kind="alt" onClick={onExit}>Main menu</Brass>
                </div>
              </Sheet>
            )}
          </aside>
          <div className="mid">
            <div className="plates">
              <Plate on={phase === "play" && !!g && !g.myTurn}>Opponent</Plate>
              <Plate on={phase === "play" && !!g?.myTurn}>{inDeploy || phase === "waiting" ? "Set line" : myTurn ? "Your turn" : "Their turn"}</Plate>
            </div>
            {board}
            {hint && <p id="hint" aria-live="polite">{hint}</p>}
          </div>
        </>
      )}
      {phase === "done" && result && (
        <div className={`result-pop duel-result ${result.won ? "win" : "lose"}`}>
          <div className={`rp-banner ${result.won ? "win" : "lose"}`}>
            {result.won !== null && <BannerArt win={result.won} />}
            <h1>{result.won === null ? "Duel ended" : result.won ? "Victory" : "Defeat"}</h1>
            {result.won && <Flares />}
          </div>
          <p className="rp-reason">{result.note}</p>
          {result.tx && <a className="tx-link" href={txLink(result.tx)} target="_blank" rel="noreferrer">View it on Starknet</a>}
          <div className="rp-actions">
            <Brass kind="big" onClick={backToLobbyFromResult}>Back to the lobby</Brass>
            <Brass kind="alt" onClick={onExit}>Main menu</Brass>
          </div>
        </div>
      )}
      {phase === "done" && medal && (
        <CollectibleMoment a={medal} collection={collection?.length ? collection : [medal.id]} onDone={() => setMedal(null)} />
      )}
      {resignAsk && (
        <ConfirmModal
          title="Resign the duel?"
          body="A resignation counts as a loss, and a ranked duel moves your rating."
          confirm="Resign"
          onCancel={() => setResignAsk(false)}
          onConfirm={() => void resign()}
        />
      )}
    </div>
  );
}
