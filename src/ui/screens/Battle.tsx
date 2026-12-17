// Battle screen: the board is a table. Cards are placed, slid and fought on it directly.
// Rendering uses a staged `view` of the board while the engine state advances instantly; every animation is
// awaited, so the next move only starts when the last one has really finished.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  autoDeploy, battleOutcome, canOrder, createBattle, deploySwap, lockFormations,
  useAirdrop, useIntel, useSmokeOrder, tryMove,
} from "../../game/engine.ts";
import { legalMoves } from "../../game/board.ts";
import { EXT_BAND, HOME_START, ORDER_COST, TOWER } from "../../game/board.ts";
import { COMMANDERS, MISSIONS } from "../../game/missions.ts";
import { BOARD_W, RANK_NAME } from "../../game/ranks.ts";
import { sound } from "../../audio/sound.ts";
import { Brass, CardFace, LoadingStatus } from "../components.tsx";
import { BrassCorners, ConfirmModal, Icon, IconBtn, ProfileTag, SettingsModal, portraitFor, type SettingsProps } from "../hud.tsx";
import { BOTS } from "../../rating/elo.ts";
import { ready, BOOM_SHEET } from "../preload.ts";
import { humanError } from "../../errors.ts";
import type { RankedMatch } from "../../chain/rankedMatch.ts";
import { boxOf, clearFx, destroy, flip, ghost, nextFrame, scaleTo, scorch, sideCard, slide, smokeAt, verdict, wait, type Box } from "../fx.ts";
import type { BattleConfig, BattleEvent, BattleState, Board, OrderId, Piece } from "../../game/types.ts";

const DIRS = ["◀", "▶", "▲", "▼"];
const ORDER_INFO: Record<OrderId, { name: string; text: string }> = {
  intel: { name: "Intercept", text: "See one enemy card. They never know." },
  smoke: { name: "Smoke", text: "Block an empty square for two turns." },
  drop: { name: "Airdrop", text: "Return a lost Spy, Scout or Miner to your back row." },
};

export interface BattleHud {
  name: string; // your short name
  ranked: boolean;
  settings: Omit<SettingsProps, "onClose" | "onRestart">;
  onRestart: () => void;
  /** Leave to the menu. `started` is true once Deploy was pressed (a ranked game then counts as a loss). */
  onExit: (started: boolean) => void;
}

function dirLabel(from: number, to: number): string {
  const dc = (to % BOARD_W) - (from % BOARD_W);
  const dr = Math.floor(to / BOARD_W) - Math.floor(from / BOARD_W);
  if (dr === 0) return dc < 0 ? DIRS[0] : DIRS[1];
  return dr < 0 ? DIRS[2] : DIRS[3];
}
const img = (t: string) => `/assets/card_${t}.webp`;
/** A tiny stable tilt per card, so the hand looks dealt rather than printed on a grid. */
const tilt = (id: number | string) => {
  const n = typeof id === "number" ? id : String(id).split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  return `${(((n * 7919) % 17) - 8) * 0.14}deg`;
};

/** The jagged line across the middle of the table: contested ground. */
function Frontline() {
  const pts: string[] = [];
  for (let i = 0; i <= 80; i++) {
    const y = 14 + Math.sin(i * 1.9) * 4 + (((i * 37) % 9) - 4) * 0.9 + (i % 2 ? 3 : -3);
    pts.push(`${(i / 80) * 800},${y.toFixed(1)}`);
  }
  return (
    <svg className="frontline" viewBox="0 0 800 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="5" strokeLinejoin="bevel" transform="translate(2 3)" />
      <polyline points={pts.join(" ")} fill="none" stroke="#e9dcc0" strokeOpacity="0.5" strokeWidth="2" strokeLinejoin="bevel" strokeDasharray="14 7" />
    </svg>
  );
}

export function Battle({ config, onEnd, hud, remote, tutorial }: {
  config: BattleConfig;
  onEnd: (outcome: ReturnType<typeof battleOutcome>, state: BattleState, txHash?: string) => void;
  /** Ranked: the same table, with the enemy and the result on Starknet. */
  remote?: RankedMatch;
  tutorial?: boolean;
  hud: BattleHud;
}) {
  const sRef = useRef<BattleState | null>(null);
  if (sRef.current === null) sRef.current = createBattle(config);
  const s = sRef.current;

  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [view, setView] = useState<Board>([...s.board]);
  const viewRef = useRef<Board>(view);
  const [sel, setSel] = useState<number | null>(null);
  const [order, setOrder] = useState<OrderId | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [peeks, setPeeks] = useState<Set<string>>(new Set());
  const peeksRef = useRef(peeks);
  peeksRef.current = peeks;
  const [dealing, setDealing] = useState(true);
  const [shake, setShake] = useState(false);
  const [inspect, setInspect] = useState<Piece | null>(null);
  const [hint, setHint] = useState("");
  const [turnSide, setTurnSide] = useState<0 | 1>(1);
  const [railOpen, setRailOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | "exit" | "forfeit">(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fxPath, setFxPath] = useState<{ d: string; cls: string; tx: number; ty: number; rot: number } | null>(null);
  const [status0, setStatus] = useState(""); // what the chain is doing right now
  const [starting, setStarting] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const boardRef = useRef<HTMLElement>(null);
  const [reveal, setReveal] = useState(false);
  const [say, setSay] = useState("");
  // first-battle coaching: one line at a time, each at the moment it matters
  const firstClash = useRef<number | null>(null);
  const cpTip = useRef<"waiting" | "showing" | "done">("waiting");
  const foe = remote ? null : COMMANDERS[s.profile];
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(""), 3200);
    return () => clearTimeout(t);
  }, [say]);
  const endedRef = useRef(false);

  const meta = MISSIONS[s.mission];

  /** Change the staged board and keep a ref in step, so long animations always read the latest cards. */
  const setV = (fn: (n: Board) => void) => {
    const n = [...viewRef.current];
    fn(n);
    viewRef.current = n;
    setView(n);
  };
  const tileEl = (n: number) => boardRef.current?.children[n] as HTMLElement | undefined;
  const tileBox = (n: number) => boxOf(tileEl(n));
  const isShown = (p: Piece) => p.side === 1 || peeksRef.current.has(p.id);
  const face = (p: Piece, show: boolean) => img(show ? p.t : "back");

  useEffect(() => {
    void ready(BOOM_SHEET);
    const t = setTimeout(() => setDealing(false), 1700);
    return () => {
      clearTimeout(t);
      clearFx();
    };
  }, []);

  // ---------- trail of the last move ----------
  const dot = useCallback((n: number): [number, number] => {
    const el = boardRef.current?.children[n] as HTMLElement | undefined;
    if (!el) return [0, 0];
    const r = el.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, []);
  const shaft = useCallback((f: number, t: number, c: string) => {
    const [a, b] = dot(f);
    const [x, y] = dot(t);
    const L = Math.hypot(x - a, y - b);
    const ang = (Math.atan2(y - b, x - a) * 180) / Math.PI;
    return { cls: c, d: `M0 -5L${L - 28} -12V-24L${L} 0L${L - 28} 24V12L0 5Z`, tx: a, ty: b, rot: ang };
  }, [dot]);

  const peek = useCallback((pieces: (Piece | null)[], ms = 2000) => {
    const ids = pieces.filter((p): p is Piece => !!p).map((p) => p.id);
    setPeeks((prev) => new Set([...prev, ...ids]));
    setTimeout(() => {
      setPeeks((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }, ms);
  }, []);

  // recon post: transient peek at battle start
  useEffect(() => {
    if (s.reconPeek.length) {
      const tiles = s.reconPeek;
      const t = setTimeout(() => peek(tiles.map((i) => s.board[i])), 1800);
      return () => clearTimeout(t);
    }
  }, [s.reconPeek.length, s, peek]);

  // turn + rain body classes
  useEffect(() => {
    document.body.classList.toggle("rain", s.rain);
    document.body.classList.toggle("you-turn", s.phase === "battle" && !busy && !over);
    return () => {
      document.body.classList.remove("rain", "you-turn");
    };
  }, [s.rain, s.phase, busy, over]);

  // ---------- deploy phase ----------
  const tapDeploy = (i: number) => {
    if (sel === null) {
      setSel(i);
      setInspect(viewRef.current[i]);
      setHint("");
      return;
    }
    if (i === sel) { setSel(null); return; }
    if (deploySwap(s, sel, i)) {
      const a = sel;
      setV((n) => {
        [n[a], n[i]] = [n[i], n[a]];
      });
      sound.play("move");
      setHint("");
    } else {
      setHint("HQ stays on the back row");
    }
    setSel(null);
  };

  const doReshuffle = () => {
    autoDeploy(s);
    viewRef.current = [...s.board];
    setView(viewRef.current);
    setSel(null);
    setInspect(null);
    sound.play("move");
    setHint("");
    setDealing(true);
    setTimeout(() => setDealing(false), 900);
  };

  const doLock = async () => {
    if (remote) {
      setSel(null);
      setInspect(null);
      setHint("");
      setStarting(true);
      try {
        await remote.start(s, setStatus);
      } catch (e) {
        console.error("Could not start the onchain match", e);
        setHint(humanError(e));
        return;
      } finally {
        setStarting(false);
        setStatus("");
      }
    }
    lockFormations(s);
    viewRef.current = [...s.board];
    setView(viewRef.current);
    setSel(null);
    setInspect(null);
    sound.play("attack");
    if (foe) setSay(foe.open);
    setHint("");
    setDealing(true);
    setTimeout(() => setDealing(false), 1700);
    bump();
  };

  const doForfeit = async () => {
    if (endedRef.current || s.phase !== "battle") return;
    endedRef.current = true;
    setConfirm(null);
    s.over = "defeat";
    s.overReason = "You forfeited the engagement";
    let tx: string | undefined;
    if (remote) {
      setBusy(true);
      setStatus("Recording your forfeit on Starknet…");
      try {
        tx = await remote.abandon();
      } catch (e) {
        endedRef.current = false;
        s.over = null;
        console.error("Could not record the forfeit", e);
        setHint(humanError(e));
        return;
      } finally {
        setBusy(false);
        setStatus("");
      }
    }
    sound.play("defeat");
    setOver(true);
    setTimeout(() => onEnd(battleOutcome(s), s, tx), 900);
  };

  // ---------- animations on the table ----------
  const animateMove = async (from: number, to: number) => {
    const p = viewRef.current[from];
    const fb = tileBox(from);
    const tb = tileBox(to);
    if (!p || !fb || !tb) {
      setV((n) => {
        n[to] = n[from];
        n[from] = null;
      });
      return;
    }
    const g = ghost(fb, face(p, isShown(p)));
    g.style.rotate = tilt(p.id);
    if (p.k) g.dataset.k = "▲".repeat(Math.min(p.k, 3));
    setV((n) => {
      n[from] = null;
    });
    await nextFrame();
    sound.play("move");
    await slide(g, tb);
    setV((n) => {
      n[to] = p;
    });
    await nextFrame();
    await nextFrame();
    g.remove();
    await wait(90);
  };

  /**
   * Two cards meet on the table. The attacker slides in and strikes; hidden cards flip face up where they lie;
   * a paper tag gives the verdict; the loser cracks, blows up, smokes and scatters; the winner takes the square
   * (enemy cards flip back down). Resolves only when everything has finished.
   */
  const animateClash = async (e: BattleEvent) => {
    await ready(BOOM_SHEET);
    const A = e.attacker!, D = e.defender!;
    const from = e.from!, to = e.to!;
    const fb = tileBox(from), tb = tileBox(to);
    if (!fb || !tb) {
      setV((n) => {
        n[from] = null;
        n[to] = e.result === "a" ? A : e.result === "d" ? D : null;
      });
      return;
    }
    const bomb = D.t === "bomb";
    const aSeen = isShown(A), dSeen = isShown(D);
    const ga = ghost(fb, face(A, aSeen));
    const gd = ghost(tb, face(D, dSeen));
    ga.style.rotate = tilt(A.id);
    gd.style.rotate = tilt(D.id);
    if (A.k) ga.dataset.k = "▲".repeat(Math.min(A.k, 3));
    if (D.k) gd.dataset.k = "▲".repeat(Math.min(D.k, 3));
    setV((n) => {
      n[from] = null;
      n[to] = null;
    });
    await nextFrame();
    await nextFrame();

    // strike: the attacker lands against the defender's square
    const dx = fb.x - tb.x, dy = fb.y - tb.y;
    const contact: Box = Math.abs(dx) > Math.abs(dy)
      ? { ...tb, x: tb.x + Math.sign(dx) * tb.w * 0.7 }
      : { ...tb, y: tb.y + Math.sign(dy || 1) * tb.h * 0.7 };
    await slide(ga, contact, { ms: 340, lift: 1.05, settle: false });
    sound.play("attack");
    setShake(true);
    setTimeout(() => setShake(false), 320);

    // the reveal moment: the table goes dark, both cards rise, one beat of silence, then they turn
    const hidden = !aSeen || !dSeen;
    if (hidden) {
      setReveal(true);
      await Promise.all([scaleTo(ga, 1.3, 300), scaleTo(gd, 1.3, 300)]);
      await wait(450);
      sound.play("stamp");
    }
    const reveal: Promise<void>[] = [];
    if (!aSeen) reveal.push(flip(ga, face(A, true)));
    else reveal.push(scaleTo(ga, 1.12, 260));
    if (!dSeen) reveal.push(flip(gd, face(D, true)));
    else reveal.push(scaleTo(gd, 1.12, 260));
    await Promise.all(reveal);
    const special = bomb ? (e.result === "a" ? "Bomb defused" : "BOOM. It was a bomb")
      : A.t === "spy" && e.result === "a" && (D.t === "marshal" || D.t === "general") ? "Spy strike" : "";
    if (special) {
      sound.play("boomlow");
      setShake(true);
      setTimeout(() => setShake(false), 320);
    }
    const tag = verdict(special || e.msg!, contact, tb);

    // both fighters also stand beside the board: theirs on the left, yours on the right
    const table = boxOf(boardRef.current)!;
    const beside = (p: Piece) => sideCard(face(p, true), RANK_NAME[p.t], p.side === 1 ? "right" : "left", table);
    const sa = beside(A), sd = beside(D);
    await wait(900);

    // the loser(s) break apart on the table
    const blast = bomb ? 2.5 : e.result === "both" ? 2.1 : 1.8;
    const loud = bomb || e.result === "both";
    setTimeout(() => {
      if (loud) {
        sound.play("explosion");
        sound.play("boomlow");
      }
    }, 430);
    const breaking: Promise<void>[] = [];
    if (e.result === "d" || e.result === "both") breaking.push(destroy(ga, { blast }));
    if (e.result === "a" || e.result === "both") breaking.push(destroy(gd, { blast, fire: !(bomb && e.result === "a") }));
    // the loser's side card scatters with it
    if (e.result === "d" || e.result === "both") breaking.push(destroy(sa, { blast: 1.1 }));
    if (e.result === "a" || e.result === "both") breaking.push(destroy(sd, { blast: 1.1, fire: !(bomb && e.result === "a") }));
    if (bomb && e.result === "d") scorch(tb); // the bomb itself stays, blackened
    await Promise.all(breaking);
    setReveal(false);
    const fallen = [e.result !== "a" ? A : null, e.result !== "d" ? D : null]
      .find((p) => p && (p.t === "marshal" || p.t === "general"));
    if (foe && fallen) setSay(fallen.side === 0 ? foe.hurt : foe.gloat);

    // the winner takes the square; enemy cards flip back down
    const winnerGhost = e.result === "a" ? ga : e.result === "d" ? gd : null;
    const winner = e.result === "a" ? A : e.result === "d" ? D : null;
    void tag.remove();
    if (winnerGhost && winner) {
      await scaleTo(winnerGhost, 1, 200);
      if (e.result === "a") await slide(winnerGhost, tb, { ms: 300, lift: 1.05 });
      if (!isShown(winner)) await flip(winnerGhost, face(winner, false), { scale: 1 });
    }
    const live = winner && s.board[to]?.id === winner.id ? s.board[to] : winner;
    setV((n) => {
      n[to] = live;
    });
    await nextFrame();
    await nextFrame();
    ga.remove();
    gd.remove();
    sa.remove();
    sd.remove();
    await wait(380); // a beat on the table before the next move
  };

  // ---------- the full round ----------
  /** Ranked only: sign the finished game off on Starknet, then show the result. */
  const settleRemote = async () => {
    setSettleError(null);
    setStatus("Settling on Starknet…");
    try {
      const tx = await remote!.settle();
      onEnd(battleOutcome(s), s, tx);
    } catch (e) {
      console.error("Could not settle the ranked match", e);
      setSettleError(humanError(e));
    } finally {
      setStatus("");
    }
  };

  const playRound = async (from: number, to: number) => {
    let evs: BattleEvent[];
    if (remote) {
      setBusy(true);
      setSel(null);
      setHint("");
      setStatus("Enemy is thinking…");
      try {
        evs = await remote.play(s, from, to);
      } catch (e) {
        // show the board as the chain game has it, and let the player carry on
        viewRef.current = [...s.board];
        setView(viewRef.current);
        console.error("Could not complete the move", e);
        setHint(humanError(e));
        setBusy(false);
        return;
      } finally {
        setStatus("");
      }
    } else {
      evs = tryMove(s, from, to);
    }
    if (!evs.length) { setBusy(false); return; }
    setBusy(true);
    setSel(null);
    setOrder(null);
    setInspect(null);
    setFxPath(null);
    for (const e of evs) {
      if (e.type === "move") {
        const mover = viewRef.current[e.from!];
        if (mover) setTurnSide(mover.side);
        await animateMove(e.from!, e.to!);
      } else if (e.type === "clash") {
        setTurnSide(e.attacker!.side);
        await animateClash(e);
      } else if (e.type === "hold") {
        await wait(350);
        setV(() => undefined);
        await wait(250);
      } else if (e.type === "spot") {
        peek([s.board[e.to!]]);
        setHint("Recon: a card is revealed");
      } else if (e.type === "gift") {
        sound.play("stamp");
        setHint(e.side === 1 ? "Gift opened: +2 CP and an enemy card shown" : "The enemy took a gift");
        await wait(1100);
      } else if (e.type === "rain") {
        setHint(e.raining ? "Rain: Scouts grounded" : "Clear: Scouts run");
        await wait(600);
      }
    }
    // the staged board and the engine must agree before anyone moves again
    viewRef.current = [...s.board];
    setView(viewRef.current);
    setTurnSide(1);
    if (s.over && !endedRef.current) {
      endedRef.current = true;
      sound.play(s.over === "victory" ? "victory" : "defeat");
      await wait(400);
      setOver(true);
      await wait(2000); // every card turns face up, then a beat to read the final position
      if (remote) { await settleRemote(); return; }
      setBusy(false);
      onEnd(battleOutcome(s), s);
      return;
    }
    if (s.last) setFxPath(shaft(s.last[0], s.last[1], `trail${s.lastBy ? "" : "foe"}`));
    setHint("");
    setBusy(false);
    bump();
  };

  // ---------- battle phase taps ----------
  const tapBattle = (i: number) => {
    if (order) return tapOrderTarget(i);
    const p = view[i];
    if (sel !== null && legalMoves(s, sel).includes(i)) {
      void playRound(sel, i);
      return;
    }
    if (p && p.side === 1) {
      setSel(i === sel ? null : i);
      setInspect(i === sel ? null : p);
      setHint(p.t === "flag" ? "HQ never moves" : "");
    } else {
      setSel(null);
      setInspect(p && isShown(p) ? p : null);
    }
  };

  // ---------- orders ----------
  const tapOrderTarget = (i: number) => {
    if (order === "intel") {
      const p = useIntel(s, i);
      if (p) {
        peek([p]);
        setHint(`Revealed: ${RANK_NAME[p.t]}`);
        sound.play("move");
      }
    } else if (order === "smoke") {
      if (useSmokeOrder(s, i)) {
        const b = tileBox(i);
        if (b) void smokeAt(b, { count: 18, size: 1.1, life: 1500, color: [150, 146, 136], alpha: 0.5, rise: 20 });
        setHint("Smoke deployed");
        sound.play("move");
      }
    } else if (order === "drop") {
      const p = useAirdrop(s, i);
      if (p) {
        setV((n) => {
          n[i] = p;
        });
        setHint(`${RANK_NAME[p.t]} returned`);
        sound.play("move");
      }
    }
    setOrder(null);
    bump();
  };

  const status =
    s.mission === "railyard"
      ? `Tower ${s.control[1]}-${s.control[0]}`
      : s.mission === "enemycommand"
        ? `Depots ${s.depotsWrecked}/2`
        : s.mission === "nightstorm"
          ? s.rain ? "RAIN!" : "Clear"
          : "";

  const moves = sel !== null && s.phase === "battle" && !busy ? legalMoves(s, sel) : [];
  const extBand = s.mission === "extraction" ? EXT_BAND : [];

  const bot = BOTS.find((b) => b.id === config.profile) ?? BOTS[0];
  const foeActive = s.phase === "battle" && !over && busy && turnSide === 0;
  const meActive = s.phase === "battle" && !over && !(busy && turnSide === 0);

  const hudRight = (
    <div className="hud-right">
      {s.phase === "battle" && <IconBtn label="Forfeit" icon="flag" danger onClick={() => setConfirm("forfeit")} disabled={over || busy} />}
      <IconBtn label="Settings" icon="gear" onClick={() => setSettingsOpen(true)} />
      <IconBtn label="Exit" icon="exit" danger onClick={() => setConfirm("exit")} />
    </div>
  );
  const modals = (
    <>
      {settingsOpen && <SettingsModal {...hud.settings} onRestart={hud.ranked || remote ? undefined : () => { setSettingsOpen(false); setConfirm(null); hud.onRestart(); }} onClose={() => setSettingsOpen(false)} />}
      {settleError && (
        <ConfirmModal
          title="The result is not recorded yet"
          body={settleError}
          confirm="Try again"
          onCancel={() => hud.onExit(false)}
          cancel="Leave"
          onDismiss={() => undefined}
          onConfirm={() => void settleRemote()}
        />
      )}
      {confirm === "exit" && (
        <ConfirmModal
          title="Leave the match?"
          body={hud.ranked && s.phase === "battle" ? "This is a ranked match. Leaving now counts as a loss." : "Your progress in this battle will be lost."}
          confirm="Exit"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { if (remote && !s.over) void remote.abandon().catch(() => undefined); hud.onExit(s.phase === "battle" && !s.over); }}
        />
      )}
      {confirm === "forfeit" && (
        <ConfirmModal
          title="Forfeit this battle?"
          body={hud.ranked ? "The engagement ends as a defeat and your rating drops." : "The engagement ends as a defeat."}
          confirm="Forfeit"
          onCancel={() => setConfirm(null)}
          onConfirm={() => void doForfeit()}
        />
      )}
    </>
  );

  // ---------- deploy: only your two rows, on the table ----------
  if (s.phase === "deploy") {
    return (
      <div className="screen wide deploy-screen" id="battle-screen">
        <div className="hud-top"><div />{hudRight}</div>
        <div className="deploy-stage" aria-busy={starting}>
          <div className="board-wrap deploy-wrap">
            <BrassCorners />
            <section id="board" className="deploy-board" aria-label="Your formation">
              {view.slice(HOME_START).map((p, k) => {
                const i = HOME_START + k;
                return (
                  <CardFace
                    key={i}
                    p={p}
                    show
                    className={`c p mine zone${i === sel ? " sel" : ""}${dealing ? " deal" : ""}`}
                    ariaLabel={p ? RANK_NAME[p.t] : "Empty"}
                    onClick={() => p && !starting && tapDeploy(i)}
                    style={{ ["--rot" as string]: p ? tilt(p.id) : undefined, ["--d" as string]: `${k * 35}ms`, cursor: "grab" }}
                  />
                );
              })}
            </section>
          </div>
          {starting
            ? <LoadingStatus label={status0 || "Preparing your army…"} />
            : hint && <p className="deploy-prompt" aria-live="polite">{hint}</p>}
          <div className="deploy-actions">
            <Brass kind="alt" onClick={doReshuffle} disabled={starting}>Reshuffle</Brass>
            <Brass kind="big" onClick={() => void doLock()} disabled={starting}>{starting ? "Preparing…" : "Deploy"}</Brass>
          </div>
        </div>
        {modals}
      </div>
    );
  }

  if (s.log.length && firstClash.current === null) firstClash.current = s.turns;
  if (cpTip.current === "waiting" && s.cp >= ORDER_COST.intel) cpTip.current = "showing";
  else if (cpTip.current === "showing" && s.cp < ORDER_COST.intel) cpTip.current = "done";
  const tip = !tutorial || remote || over ? ""
    : cpTip.current === "showing" ? "You have 2 CP. Open your orders and use Intercept to see a card without risking yours."
    : firstClash.current === null ? "Their cards are hidden. Attack one to find out what it is."
    : s.turns - firstClash.current < 2 ? "That clash revealed a card. Remember it." : "";

  // ---------- battle ----------
  const crateTiles = s.hazards;
  return (
    <div className={`screen wide table-battle cmd${shake ? " shake" : ""}${reveal ? " reveal" : ""}`} id="battle-screen">
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />

      <div className="hud-top">
        <div className="mission-chip">
          <b>{meta.name}</b>
          <span>Turn {s.turns + 1}{s.limit ? ` of ${s.limit}` : ""}</span>
          {status && <span>{status}</span>}
        </div>
        {hudRight}
      </div>

      <ProfileTag tone="foe" name={foe?.name ?? bot.name} art={`/assets/profile_${bot.id}.webp`} active={foeActive} />

      {!remote && <div className={`orders${railOpen ? " open" : ""}`}>
        <button className="orders-toggle" aria-label={railOpen ? "Collapse orders" : "Expand orders"} aria-expanded={railOpen} onClick={() => setRailOpen((o) => !o)}>
          <Icon d="chevron" size={16} />
        </button>
        {(["intel", "smoke", "drop"] as OrderId[]).map((o) => (
          <button
            key={o}
            className={`ord${order === o ? " on" : ""}`}
            disabled={busy || !!over || !canOrder(s, o)}
            title={`${ORDER_INFO[o].name} (${ORDER_COST[o]} CP): ${ORDER_INFO[o].text}`}
            onClick={() => {
              setOrder(o === order ? null : o);
              setSel(null);
              setHint(
                o === "intel" ? "Tap an enemy card"
                  : o === "smoke" ? "Tap an empty square"
                    : "Tap an empty back-row square",
              );
            }}
          >
            <img src={`/assets/order_${o}.webp`} alt="" aria-hidden="true" />
            <span className="ord-txt"><b>{ORDER_INFO[o].name}</b><small>{ORDER_INFO[o].text}</small></span>
            <em>{ORDER_COST[o]}</em>
          </button>
        ))}
      </div>}

      <ProfileTag tone="me" name={hud.name} art={portraitFor(hud.name, bot.id)} active={meActive} cp={remote ? undefined : s.cp} />

      <div className="mid">
        <div
          className="board-wrap table-board"
          onPointerMove={(ev) => {
            if (ev.pointerType !== "mouse" || sel !== null || busy) return;
            const el = (ev.target as HTMLElement).closest?.("#board .c");
            if (!el || !boardRef.current) return setInspect(null);
            const idx = Array.prototype.indexOf.call(boardRef.current.children, el);
            const p = viewRef.current[idx];
            setInspect(p && (p.side === 1 || peeks.has(p.id) || over) ? p : null);
          }}
          onPointerLeave={() => sel === null && setInspect(null)}
        >
          <section id="board" ref={boardRef as React.RefObject<HTMLElement>} aria-label="Battlefield">
            {view.map((p, i) => {
              const isHz = crateTiles.includes(i);
              const show = !!p && (p.side === 1 || (over && !p.unknown) || peeks.has(p.id));
              const cls = [
                "c",
                isHz ? "hz hz-crate" : "",
                p ? "p" + (p.side === 1 ? " mine" : "") : "",
                p && dealing ? " deal" : "",
                p && over && p.side === 0 ? " turnup" : "",
                i === sel ? " sel" : "",
                s.last?.includes(i) ? " last" : "",
                moves.includes(i) ? (p ? " hit" : " go") : "",
                extBand.includes(i) ? " ext" : "",
                TOWER.includes(i) && s.mission === "railyard" ? " tower" : "",
                s.smoke?.i === i ? " smoke" : "",
                p && p.vip && s.mission === "extraction" ? " vip" : "",
                p && p.k ? " vet" : "",
                !p && s.gifts?.includes(i) ? " gift" : "",
              ].filter(Boolean).join(" ");
              return (
                <CardFace
                  key={i}
                  p={isHz ? null : p}
                  show={show}
                  className={cls}
                  dataK={p && p.k ? "▲".repeat(Math.min(p.k, 3)) : undefined}
                  dataDir={moves.includes(i) ? dirLabel(sel!, i) : undefined}
                  ariaLabel={p ? (show ? RANK_NAME[p.t] : "Hidden enemy card") : isHz ? "Crate" : `Empty, column ${(i % BOARD_W) + 1}, row ${Math.floor(i / BOARD_W) + 1}`}
                  onClick={() => {
                    if (over || busy) return;
                    tapBattle(i);
                  }}
                  style={{
                    ["--rot" as string]: p ? tilt(p.id) : undefined,
                    ["--d" as string]: `${(i % BOARD_W) * 40 + Math.floor(i / BOARD_W) * 25}ms`,
                  }}
                />
              );
            })}
          </section>
          <Frontline />
        </div>
        {say && foe && <p className="foe-say" aria-live="polite"><b>{foe.name}</b> {say}</p>}
        {tip && <p className="coach" aria-live="polite">{tip}</p>}
        {(status0 || hint) && <p id="hint">{status0 || hint}</p>}
      </div>

      <div className={`inspect${inspect ? " on" : ""}`} aria-hidden={!inspect}>
        {inspect && (
          <>
            <i style={{ backgroundImage: `url(${img(inspect.t)})` }} />
            <span>{RANK_NAME[inspect.t]}</span>
          </>
        )}
      </div>

      {/* trail of the last move */}
      <svg id="fx" aria-hidden="true">
        {fxPath && (
          <path className={fxPath.cls} d={fxPath.d} transform={`translate(${fxPath.tx} ${fxPath.ty}) rotate(${fxPath.rot})`} />
        )}
      </svg>
      {modals}
    </div>
  );
}
