// Multiplayer: two real players, one on-chain match. Lobby -> deploy -> (wait for an opponent) -> play -> settle.
// The game rules and the signed-move protocol live in chain/duel.ts; this screen only draws them and sends the
// transactions. No wallet popups: a session key signs, the gateway pays the fee.
import { useEffect, useReducer, useRef, useState } from "react";
import { Brass, CardFace, LoadingStatus, Plate, Sheet } from "../components.tsx";
import { useSession } from "../../chain/session.tsx";
import { GAME_ADDRESS, txLink } from "../../chain/config.ts";
import { confirmed, ensureSession, openWallet } from "../../chain/wallet.ts";
import { BOMB, GENERAL, HQ, LAYOUTS, MARSHAL, MINER, SCOUT, SPY, onBackRow, startTile } from "../../chain/engine.ts";
import {
  DuelGame, DUEL_STATUS, RANKED_LAYOUT, inviteOf, newInviteSecret, other, type ChainDuel, type Side, type Terms,
} from "../../chain/duel.ts";
import {
  chainId, chainNow, createdDuelId, currentDuelId, forgetDuel, httpRelay, inviteFromHash, inviteLink, loadDuel, openDuels, readDuel, saveDuel, type OpenDuel,
} from "../../chain/duelChain.ts";
import { humanError } from "../../errors.ts";
import type { EmbeddedWallet } from "../../wallet-sdk/index.ts";
import type { Piece, Rank } from "../../game/types.ts";

type Phase = "lobby" | "deploy" | "working" | "waiting" | "play" | "settling" | "done" | "error";
const CARD: Record<number, Rank> = { [HQ]: "flag", [SPY]: "spy", [SCOUT]: "scout", [MINER]: "miner", [GENERAL]: "general", [MARSHAL]: "marshal", [BOMB]: "bomb" };
const mk = (t: Rank, side: 0 | 1, k: number, i: number): Piece => ({ id: String(i), t, side, k, seen: true, moved: false });
const MISSIONS = [{ id: 0, name: "Coastline" }, { id: 1, name: "Rail yard" }, { id: 4, name: "Night storm" }];
/** The other player is slow after this long, and "Call time" appears. */
const SLOW_MS = 90_000;

interface Plan { side: Side; join?: { id: number; secret: string; duel?: OpenDuel }; terms: Terms; priv: boolean }

export function Duel({ onExit }: { onExit: () => void }) {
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
  const [ranked, setRanked] = useState(false);
  const [priv, setPriv] = useState(false);
  const [mission, setMission] = useState(0);
  const [result, setResult] = useState<{ won: boolean | null; tx: string | null; note: string } | null>(null);
  const [slow, setSlow] = useState(false);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const gameRef = useRef<DuelGame | null>(null);
  const walletRef = useRef<EmbeddedWallet | null>(null);
  const chainRef = useRef<ChainDuel | null>(null);
  const stop = useRef(false);
  const invite = useRef(inviteFromHash());

  useEffect(() => { stop.current = false; return () => { stop.current = true; }; }, []);
  useEffect(() => {
    if (phase !== "lobby") return;
    let dead = false;
    openDuels().then((d) => { if (!dead) setOpen(d); }).catch(() => { if (!dead) setOpen([]); });
    return () => { dead = true; };
  }, [phase]);

  const fail = (e: unknown) => { console.error("Duel action failed", e); setError(humanError(e)); setPhase("error"); };
  const side: Side = plan?.side ?? 1;
  const g = gameRef.current;

  // ---------- lobby ----------
  const deployFor = (p: Plan) => {
    setPlan(p); setRanks(DuelGame.randomRanks(p.side)); setPick(null); setHint(""); setPhase("deploy");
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

  // ---------- deploy: tap two of your cards to swap them ----------
  const idxAt = (display: number) => (side === 1 ? display - 32 : 47 - display);
  const tapDeploy = (display: number) => {
    if (display < 32) return;
    const idx = idxAt(display);
    if (pick === null) { setPick(idx); return; }
    if (pick === idx) { setPick(null); return; }
    const next = [...ranks];
    [next[pick], next[idx]] = [next[idx]!, next[pick]!];
    setPick(null);
    if (!onBackRow(side, startTile(side, next.indexOf(HQ)))) { setHint("HQ stays on the back row"); return; }
    setRanks(next); setHint("");
  };

  // ---------- start: wallet, session, commitment, create_duel or join_duel ----------
  const begin = async () => {
    const id = session.identity();
    if (!id) return fail(new Error("You are signed out. Sign in with Google first."));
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
    const game = gameRef.current!;
    const cid = await chainId();
    try {
      // 1. wait until someone has joined
      for (;;) {
        if (stop.current) return;
        const d = await readDuel(duelId);
        if (d.status >= DUEL_STATUS.creatorWon) { await finishFromChain(d); return; }
        if (d.status === DUEL_STATUS.active) { chainRef.current = d; break; }
        await new Promise((r) => setTimeout(r, 4000));
      }
      game.begin({ chainId: cid, game: GAME_ADDRESS }, chainRef.current!);
      await game.hello();
      setPhase("play"); setHint(game.side === 1 ? "Your move" : "Waiting for the first move"); bump();
      let lastChain = 0;
      // 2. play
      while (!stop.current) {
        const changed = await game.sync(game.over ? 3 : 12);
        if (changed) { saveDuel(game.toSave()); bump(); }
        if (game.trouble) setHint(game.trouble);
        setSlow(!game.over && !game.myTurn && !game.awaiting ? Date.now() - game.lastMoveAt > SLOW_MS : game.awaiting ? Date.now() - game.lastMoveAt > SLOW_MS : false);
        if (game.over) { if (await conclude(game, duelId)) return; }
        else if (Date.now() - lastChain > 10_000) { lastChain = Date.now(); if (await watchClock(game, duelId)) return; }
      }
    } catch (e) { if (!stop.current) fail(e); }
  };

  /** The chain can end a duel without us: a resignation, a timeout. And a clock may be running against me. Returns true when finished. */
  const watchClock = async (game: DuelGame, duelId: number): Promise<boolean> => {
    const d = await readDuel(duelId);
    chainRef.current = d;
    if (d.status >= DUEL_STATUS.creatorWon) { await finishFromChain(d); return true; }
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

  const finishFromChain = async (d: ChainDuel) => {
    const mine = plan?.side ?? gameRef.current!.side;
    const won = d.status === DUEL_STATUS.voided ? null : (d.status === DUEL_STATUS.joinerWon) === (mine === 1);
    forgetDuel(gameRef.current!.id);
    setResult({ won, tx: null, note: won === null ? "The duel was voided. No rating changed." : won ? "Recorded on Starknet." : "Recorded on Starknet." });
    setPhase("done");
  };

  /** The game is over on the board. The winner records it; the loser has already shown their army. Returns true when done. */
  const conclude = async (game: DuelGame, duelId: number): Promise<boolean> => {
    const d = await readDuel(duelId);
    if (d.status >= DUEL_STATUS.creatorWon) { await finishFromChain(d); return true; }
    if (game.over!.winner !== game.side) { setHint("You lost. Waiting for the winner to record it…"); return false; }
    setPhase("settling");
    try {
      // give the loser a moment to show their army, then settle with it
      for (let i = 0; i < 6 && !game.theirArmy; i++) await game.sync(3);
      let tx: string;
      if (game.theirArmy) {
        setStep("Saving your result…");
        tx = await send("settle_duel", game.settleCalldata()!);
      } else {
        setStep("Your opponent has not shown their army. Submitting the result; they have an hour to answer, or they lose…");
        tx = await send("submit_duel_result", game.submitCalldata());
      }
      const after = await readDuel(duelId);
      if (after.status >= DUEL_STATUS.creatorWon) { setResult({ won: (after.status === DUEL_STATUS.joinerWon) === (game.side === 1), tx, note: "Recorded on Starknet." }); forgetDuel(duelId); }
      else setResult({ won: null, tx, note: "Submitted. If your opponent does not answer within the hour, you win the duel. Come back and tap Claim." });
      setPhase("done");
      return true;
    } catch (e) { fail(e); return true; }
  };

  // ---------- play ----------
  const legal = phase === "play" && g && !busy ? g.legal() : [];
  const targets = sel !== null ? legal.filter(([f]) => f === sel).map(([, t]) => t) : [];
  const toTile = (display: number) => (side === 2 ? 47 - display : display);

  const tapBattle = async (tile: number) => {
    if (!g || busy || phase !== "play") return;
    if (sel !== null && legal.some(([f, t]) => f === sel && t === tile)) {
      setBusy(true); const from = sel; setSel(null); setHint("Waiting for the other player…");
      try { await g.move([from, tile]); saveDuel(g.toSave()); } catch (e) { setHint(humanError(e)); } finally { setBusy(false); bump(); }
      return;
    }
    if (g.view(tile)?.side === side && legal.some(([f]) => f === tile)) { setSel(tile); return; }
    setSel(null);
  };

  const callTime = async () => {
    if (!g) return;
    setBusy(true); setHint("Calling time…");
    try { await send("challenge_duel", g.challengeCalldata()); setHint("The clock is running on your opponent."); setSlow(false); }
    catch (e) { setHint(humanError(e)); } finally { setBusy(false); }
  };
  const resign = async () => {
    if (!g) return;
    if (!window.confirm("Resign? This counts as a loss.")) return;
    setBusy(true);
    try { const tx = await send("resign_duel", [String(g.id)]); forgetDuel(g.id); setResult({ won: false, tx, note: "You resigned." }); setPhase("done"); }
    catch (e) { setHint(humanError(e)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!g) return onExit();
    try { await send("cancel_duel", [String(g.id)]); } catch (e) { console.error("Could not cancel", e); }
    stop.current = true; forgetDuel(g.id); onExit();
  };

  // ---------- render ----------
  const cells = Array.from({ length: 48 }, (_, i) => i);
  const over = phase === "done";
  const inDeploy = phase === "deploy" || phase === "working";
  const savedId = currentDuelId();

  return (
    <div className="screen wide" id="battle-screen">
      <div className="rail rail-l">
        <Sheet id="mission-sheet">
          <h3>Multiplayer</h3>
          {g && g.id > 0 && <div className="meta-row"><span>Duel <b>{g.id}</b></span><span>Moves <b>{g.moves.length}</b></span></div>}
          {plan && <div className="meta-row"><span>{plan.terms.ranked ? "Ranked" : "Friendly"}</span><span>{MISSIONS.find((m) => m.id === plan.terms.mission)?.name}</span></div>}
          {g?.phase === "playing" && g.terms.mission === 1 && <div className="meta-row"><span>Control you <b>{g.control[g.side]}</b></span><span>them <b>{g.control[other(g.side)]}</b></span></div>}
        </Sheet>

        {phase === "lobby" && (
          <Sheet>
            <h3>Start a duel</h3>
            <label><input type="checkbox" checked={ranked} onChange={(e) => setRanked(e.target.checked)} /> Ranked (Coastline, moves your rating)</label>
            <label><input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Private: share a link</label>
            {!ranked && (
              <label>Mission <select value={mission} onChange={(e) => setMission(Number(e.target.value))}>{MISSIONS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            )}
            <div className="actions-col">
              <Brass kind="big" onClick={newDuel}>Create duel</Brass>
              {invite.current && <Brass onClick={() => void joinInvite()}>Join duel {invite.current.id}</Brass>}
              {savedId && loadDuel(savedId) && <Brass onClick={() => void resume()}>Resume duel {savedId}</Brass>}
              <Brass kind="alt" onClick={onExit}>Back</Brass>
            </div>
          </Sheet>
        )}
        {phase === "deploy" && (
          <div className="actions-col">
            <Brass kind="big" onClick={() => void begin()}>{plan?.join ? "Join duel" : "Open duel"}</Brass>
            <Brass onClick={() => { setRanks(DuelGame.randomRanks(side)); setPick(null); }}>Reshuffle</Brass>
            <Brass kind="alt" onClick={() => setPhase("lobby")}>Back</Brass>
          </div>
        )}
        {(phase === "working" || phase === "settling") && <Sheet><LoadingStatus label={step || "Working…"} /></Sheet>}
        {phase === "waiting" && (
          <Sheet>
            <h3>Waiting for an opponent</h3>
            <p>Your army is committed. The game starts the moment someone joins.</p>
            {link && <p><input readOnly value={link} onFocus={(e) => e.currentTarget.select()} style={{ width: "100%" }} /><br /><small>Send this link to a friend.</small></p>}
            <div className="actions-col"><Brass onClick={() => void cancel()}>Cancel duel</Brass></div>
          </Sheet>
        )}
        {phase === "play" && (
          <div className="actions-col">
            {slow && <Brass kind="big" disabled={busy} onClick={() => void callTime()}>Call time</Brass>}
            <Brass disabled={busy} onClick={() => void resign()}>Resign</Brass>
          </div>
        )}
        {phase === "error" && (
          <Sheet>
            <p>{error}</p>
            <div className="actions-col">
              {g && g.id > 0 && !g.over && <Brass kind="big" onClick={() => { setError(null); setPhase("waiting"); void run(g.id); }}>Try again</Brass>}
              <Brass kind="alt" onClick={onExit}>Main menu</Brass>
            </div>
          </Sheet>
        )}
        {over && result && (
          <Sheet>
            <h3>{result.won === null ? "Duel ended" : result.won ? "Victory" : "Defeat"}</h3>
            <p>{result.note}</p>
            {result.tx && <p><a href={txLink(result.tx)} target="_blank" rel="noreferrer">View the transaction</a></p>}
            <div className="actions-col"><Brass kind="big" onClick={() => { gameRef.current = null; setResult(null); setPlan(null); setPhase("lobby"); }}>Back to lobby</Brass><Brass kind="alt" onClick={onExit}>Main menu</Brass></div>
          </Sheet>
        )}
      </div>

      <div className="mid">
        {phase === "lobby" ? (
          <Sheet>
            <h3>Open duels</h3>
            {open === null && <LoadingStatus label="Looking for opponents…" />}
            {open?.length === 0 && <p>Nobody is waiting right now. Create a duel and share the link, or wait for someone to join.</p>}
            <ul>
              {open?.map((d) => (
                <li key={d.id}>
                  <b>#{d.id}</b> {d.ranked ? "Ranked" : "Friendly"} · {MISSIONS.find((m) => m.id === d.mission)?.name} · rating {d.creatorRating}{" "}
                  <Brass kind="alt" onClick={() => joinOpen(d)}>Join</Brass>
                </li>
              ))}
            </ul>
          </Sheet>
        ) : (
          <>
            <div className="plates">
              <Plate on={phase === "play" && !!g && !g.myTurn}>Opponent</Plate>
              <Plate on={phase === "play" && !!g?.myTurn}>{over ? "Over" : inDeploy || phase === "waiting" ? "Set line" : g?.myTurn ? "Your turn" : "Their turn"}</Plate>
            </div>
            <section id="board" aria-label="Battlefield">
              {cells.map((d) => {
                const tile = toTile(d);
                const hazard = LAYOUTS[plan?.terms.layout ?? g?.terms.layout ?? 1]!.has(tile);
                let p: Piece | null = null; let show = false; let k = 0;
                if (inDeploy || phase === "waiting") {
                  if (d >= 32) { p = mk(CARD[ranks[idxAt(d)] ?? g?.army.ranks[idxAt(d)] ?? 2]!, 1, 0, d); show = true; }
                  else if (d < 16) p = mk("scout", 0, 0, d);
                } else {
                  const v = g?.view(tile);
                  if (v) { k = v.kills; if (v.rank !== null) { p = mk(CARD[v.rank]!, v.side === side ? 1 : 0, k, d); show = true; } else p = mk("scout", 0, 0, d); }
                }
                const last = g && g.moves.length ? g.moves[g.moves.length - 1]! : null;
                const cls = ["c", hazard ? "hz" : "", p ? "p" + (p.side === 1 ? " mine" : "") : "",
                  (inDeploy ? pick !== null && d === (side === 1 ? 32 + pick : 47 - pick) : tile === sel) ? " sel" : "",
                  last?.includes(tile) ? " last" : "", targets.includes(tile) ? (p ? " hit" : " go") : "", p && k ? " vet" : ""].filter(Boolean).join(" ");
                return (
                  <CardFace key={d} p={hazard ? null : p} show={show} className={cls} dataK={p && k ? "▲".repeat(Math.min(k, 3)) : undefined}
                    ariaLabel={p ? (show ? "Card" : "Hidden enemy card") : hazard ? "Blocked" : "Empty"}
                    onClick={() => { if (over || busy) return; if (phase === "deploy") tapDeploy(d); else if (phase === "play") void tapBattle(tile); }} />
                );
              })}
            </section>
          </>
        )}
        {hint && <p id="hint">{hint}</p>}
      </div>

      <div className="rail rail-r">
        <Sheet>
          <h3>How it works</h3>
          <p>Your army is sealed on Starknet. Every move is signed by both of you, and the contract replays the game to record the winner. If your opponent leaves, call time and the chain decides.</p>
        </Sheet>
      </div>
    </div>
  );
}
