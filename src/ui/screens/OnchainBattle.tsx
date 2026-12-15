// On-chain match: you arrange 16 cards, the army is committed on Starknet, you play the bot through the match server,
// and the result is settled in one transaction. No wallet popups: a session key signs, the gateway pays the fee.
import { useReducer, useRef, useState } from "react";
import { Brass, CardFace, Plate, Sheet } from "../components.tsx";
import { trackEvent } from "../../analytics/index.ts";
import { useSession } from "../../chain/session.tsx";
import { GAME_ADDRESS, chainConfig, txLink } from "../../chain/config.ts";
import { confirmed, ensureSession, openWallet, startedMatchId } from "../../chain/wallet.ts";
import { OnchainGame, randomRanks, type GameEvent } from "../../chain/onchain.ts";
import { BOMB, GENERAL, HAZARDS, HQ, MARSHAL, MINER, SCOUT, SPY, onBackRow, startTile } from "../../chain/engine.ts";
import type { EmbeddedWallet } from "../../wallet-sdk/index.ts";
import type { Piece, Rank } from "../../game/types.ts";

type Phase = "deploy" | "starting" | "play" | "settling" | "done" | "error";

const CARD: Record<number, Rank> = { [HQ]: "flag", [SPY]: "spy", [SCOUT]: "scout", [MINER]: "miner", [GENERAL]: "general", [MARSHAL]: "marshal", [BOMB]: "bomb" };
const NAME: Record<number, string> = { [HQ]: "HQ", [SPY]: "Spy", [SCOUT]: "Scout", [MINER]: "Miner", [GENERAL]: "General", [MARSHAL]: "Marshal", [BOMB]: "Bomb" };
const mk = (t: Rank, side: 0 | 1, k: number, i: number): Piece => ({ id: String(i), t, side, k, seen: true, moved: false });

function describe(events: GameEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.type !== "clash") continue;
    const who = e.by === 1 ? "You" : "Enemy";
    const verdict = e.result === "a" ? "attacker wins" : e.result === "d" ? "defender holds" : "both fall";
    out.push(`${who}: ${NAME[e.attacker.rank]} attacks ${NAME[e.defender.rank]}, ${verdict}.`);
  }
  return out;
}

const friendly = (e: unknown): string => {
  const m = e instanceof Error ? e.message : String(e);
  return /Failed to fetch|NetworkError|Load failed/i.test(m)
    ? `${m}. Check that ports 8790 and 8791 are set to Public in the Codespace, that both servers are running, and that their CORS lists include this page's address.`
    : m;
};

export function OnchainBattle({ onExit }: { onExit: () => void }) {
  const session = useSession();
  const [phase, setPhase] = useState<Phase>("deploy");
  const [ranks, setRanks] = useState<number[]>(() => randomRanks());
  const [pick, setPick] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [step, setStep] = useState("");
  const [hint, setHint] = useState("Tap two of your cards to swap them. The HQ must stay on the back row.");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [last, setLast] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<{ winner: 1 | 2 | 0; tx: string | null } | null>(null);
  const [retreating, setRetreating] = useState(false);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const gameRef = useRef<OnchainGame | null>(null);
  const walletRef = useRef<EmbeddedWallet | null>(null);
  const winnerRef = useRef<1 | 2>(2);
  const finRef = useRef<{ calldata: string[] } | null>(null);

  const g = gameRef.current;
  const legal = phase === "play" && g && !busy ? g.legal() : [];
  const targets = sel !== null ? legal.filter(([f]) => f === sel).map(([, t]) => t) : [];

  const fail = (e: unknown) => { setError(friendly(e)); setPhase("error"); };

  // ---------- start: wallet, session, commitment, start_match ----------
  const begin = async () => {
    const id = session.identity();
    if (!id) return fail(new Error("You are signed out. Sign in with Google first."));
    setPhase("starting");
    setError(null);
    try {
      setStep("Preparing your wallet…");
      const wallet = await openWallet(id);
      walletRef.current = wallet;
      if (!wallet.hasActiveSession()) {
        setStep("Registering a session key. One sponsored transaction, this can take a minute…");
        await ensureSession(wallet);
      }
      const game = new OnchainGame({ matchUrl: chainConfig().matchUrl, token: session.accessToken, address: id.address }, ranks);
      setStep("Committing your army…");
      await game.create();
      setStep("Starting the match on Starknet…");
      const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "start_match", calldata: game.startCalldata() }]);
      const id2 = startedMatchId(await confirmed(tx.transactionHash));
      await game.started(id2);
      gameRef.current = game;
      setLog([]);
      setPhase("play");
      trackEvent("onchain_match_start");
      setHint("Your move. Tap a card, then a highlighted square.");
    } catch (e) { fail(e); }
  };

  // ---------- deploy ----------
  const tapDeploy = (tile: number) => {
    if (tile < 32) return;
    const idx = tile - 32;
    if (pick === null) { setPick(idx); return; }
    if (pick === idx) { setPick(null); return; }
    const next = [...ranks];
    [next[pick], next[idx]] = [next[idx]!, next[pick]!];
    setPick(null);
    if (!onBackRow(1, startTile(1, next.indexOf(HQ)))) { setHint("The HQ must stay on the back row."); return; }
    setRanks(next);
    setHint("Tap two of your cards to swap them. The HQ must stay on the back row.");
  };

  // ---------- play ----------
  const tapBattle = async (tile: number) => {
    const game = gameRef.current;
    if (!game || busy || phase !== "play") return;
    if (sel !== null && legal.some(([f, t]) => f === sel && t === tile)) { await doMove([sel, tile]); return; }
    if (game.view(tile)?.side === 1 && legal.some(([f]) => f === tile)) { setSel(tile); return; }
    setSel(null);
  };

  const doMove = async (mv: [number, number]) => {
    const game = gameRef.current!;
    setBusy(true);
    setSel(null);
    setHint("Enemy is thinking…");
    try {
      const r = await game.step(mv);
      const lines = describe(r.events);
      if (lines.length) setLog((l) => [...lines.reverse(), ...l]);
      const lastMove = [...r.events].reverse().find((e): e is Extract<GameEvent, { from: number }> => "from" in e && typeof e.from === "number");
      setLast(lastMove ? [lastMove.from, lastMove.to] : mv);
      if (r.over) { bump(); await conclude(r.over.winner); return; }
      if (r.stalled) { setHint("This game reached the 1000-move limit. It cannot be settled; the contract owner can void it."); bump(); return; }
      if (game.legal().length === 0) {
        const p = await game.pinned();
        if (p.over) { bump(); await conclude(p.over.winner); return; }
      }
      setHint("Your move.");
      bump();
    } catch (e) {
      setHint(friendly(e));
      bump();
    } finally {
      setBusy(false);
    }
  };

  // ---------- finish: server signs, one settle transaction ----------
  const settle = async () => {
    const game = gameRef.current!;
    const wallet = walletRef.current!;
    setPhase("settling");
    setError(null);
    try {
      setStep("The server is checking the game and signing it…");
      finRef.current ??= await game.finish();
      setStep("Settling on Starknet…");
      const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "settle_match", calldata: finRef.current.calldata }]);
      await confirmed(tx.transactionHash);
      setResult({ winner: winnerRef.current, tx: tx.transactionHash });
      setPhase("done");
      trackEvent("onchain_match_end", { victory: winnerRef.current === 1 });
    } catch (e) { fail(e); }
  };
  const conclude = async (winner: 1 | 2) => { winnerRef.current = winner; await settle(); };

  const retreat = async () => {
    if (!retreating) { setRetreating(true); setHint("Retreating counts as a loss. Tap again to confirm."); return; }
    const game = gameRef.current!;
    setPhase("settling");
    setStep("Recording your retreat on Starknet…");
    try {
      const tx = await walletRef.current!.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "abandon_match", calldata: [String(game.matchId)] }]);
      await confirmed(tx.transactionHash);
      setResult({ winner: 2, tx: tx.transactionHash });
      setPhase("done");
      trackEvent("onchain_match_end", { victory: false, reason: "retreat" });
    } catch (e) { fail(e); }
  };

  const again = () => {
    gameRef.current = null; finRef.current = null; setResult(null); setLog([]); setLast(null);
    setRanks(randomRanks()); setPick(null); setSel(null); setRetreating(false); setError(null);
    setHint("Tap two of your cards to swap them. The HQ must stay on the back row.");
    setPhase("deploy");
  };

  // ---------- render ----------
  const inDeploy = phase === "deploy" || phase === "starting";
  const cells = Array.from({ length: 48 }, (_, i) => i);
  const over = phase === "done";
  const canRetrySettle = phase === "error" && !!finRef.current;

  return (
    <div className="screen wide" id="battle-screen">
      <div className="rail rail-l">
        <Sheet id="mission-sheet">
          <h3>On-chain match</h3>
          <p>Capture the enemy HQ. Your army is committed on Starknet before the first move and checked when the game ends.</p>
          {g && <div className="meta-row"><span>Match <b>{g.matchId}</b></span><span>Moves <b>{g.moves.length}</b></span></div>}
        </Sheet>

        {phase === "deploy" && (
          <div className="actions-col">
            <Brass kind="big" onClick={begin}>Start match</Brass>
            <Brass onClick={() => { setRanks(randomRanks()); setPick(null); }}>Reshuffle</Brass>
            <Brass kind="alt" onClick={onExit}>Back</Brass>
          </div>
        )}
        {(phase === "starting" || phase === "settling") && <Sheet><p>{step}</p></Sheet>}
        {phase === "play" && (
          <div className="actions-col">
            <Brass disabled={busy} onClick={() => void retreat()}>{retreating ? "Confirm retreat" : "Retreat"}</Brass>
          </div>
        )}
        {phase === "error" && (
          <Sheet>
            <p>{error}</p>
            <div className="actions-col">
              {canRetrySettle
                ? <Brass kind="big" onClick={() => void settle()}>Try settling again</Brass>
                : <Brass kind="big" onClick={gameRef.current ? onExit : again}>{gameRef.current ? "Leave" : "Back to setup"}</Brass>}
              <Brass kind="alt" onClick={onExit}>Main menu</Brass>
            </div>
          </Sheet>
        )}
        {over && result && (
          <Sheet>
            <h3>{result.winner === 1 ? "Victory" : "Defeat"}</h3>
            <p>Recorded on Starknet.</p>
            {result.tx && <p><a href={txLink(result.tx)} target="_blank" rel="noreferrer">View the transaction</a></p>}
            <div className="actions-col">
              <Brass kind="big" onClick={again}>Play again</Brass>
              <Brass kind="alt" onClick={onExit}>Main menu</Brass>
            </div>
          </Sheet>
        )}
      </div>

      <div className="mid">
        <div className="plates">
          <Plate on={busy}>Enemy</Plate>
          <Plate on={phase === "play" && !busy}>{over ? "Over" : inDeploy ? "Set line" : "Your turn"}</Plate>
        </div>
        <section id="board" aria-label="Battlefield">
          {cells.map((i) => {
            const hazard = HAZARDS.has(i);
            let p: Piece | null = null;
            let show = false;
            let k = 0;
            if (inDeploy) {
              if (i >= 32) { p = mk(CARD[ranks[i - 32]!]!, 1, 0, i); show = true; }
              else if (i < 16) p = mk("scout", 0, 0, i);
            } else {
              const v = g?.view(i);
              if (v) {
                k = v.kills;
                if (v.rank !== null) { p = mk(CARD[v.rank]!, v.side === 1 ? 1 : 0, k, i); show = true; }
                else p = mk("scout", 0, 0, i);
              }
            }
            const cls = [
              "c",
              hazard ? "hz" : "",
              p ? "p" + (p.side === 1 ? " mine" : "") : "",
              (inDeploy ? pick !== null && i === 32 + pick : i === sel) ? " sel" : "",
              last?.includes(i) ? " last" : "",
              targets.includes(i) ? (p ? " hit" : " go") : "",
              p && k ? " vet" : "",
            ].filter(Boolean).join(" ");
            return (
              <CardFace
                key={i}
                p={hazard ? null : p}
                show={show}
                className={cls}
                dataK={p && k ? "▲".repeat(Math.min(k, 3)) : undefined}
                ariaLabel={p ? (show ? NAME[Object.keys(CARD).map(Number).find((r) => CARD[r] === p!.t) ?? 0]! : "Hidden enemy card") : hazard ? "Blocked" : "Empty"}
                onClick={() => {
                  if (over || busy) return;
                  if (phase === "deploy") tapDeploy(i);
                  else if (phase === "play") void tapBattle(i);
                }}
              />
            );
          })}
        </section>
        <p id="hint">{hint}</p>
      </div>

      <div className="rail rail-r">
        <details className="logbox sheet" open>
          <summary><b>Battle log</b></summary>
          <ul id="log">
            {log.length === 0 && <li><span className="none">No contact yet.</span></li>}
            {log.map((l, i) => <li key={i}><span>{l}</span></li>)}
          </ul>
        </details>
      </div>
    </div>
  );
}
