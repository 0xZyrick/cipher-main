import { cardImg } from "../skin.ts";
// Battle screen: the board is a table. Cards are placed, slid and fought on it directly.
// Rendering uses a staged `view` of the board while the engine state advances instantly; every animation is
// awaited, so the next move only starts when the last one has really finished. The table is locked throughout
// a round, and the enemy's move is announced before it happens.
import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import {
  autoDeploy, battleOutcome, canOrder, createBattle, deploySwap, lockFormations,
  useAirdrop, useIntel, useSmokeOrder, tryMove,
} from "../../game/engine.ts";
import { legalMoves } from "../../game/board.ts";
import { EXT_BAND, HOME_START, KOH_TARGET, ORDER_COST, TOWER } from "../../game/board.ts";
import { COMMANDERS, MISSION_RULES, MISSIONS, SHORT_TASK, STAR_TASKS } from "../../game/missions.ts";
import { BOARD_W, RANK_NAME, RANK_VALUE } from "../../game/ranks.ts";
import { sound } from "../../audio/sound.ts";
import { Brass, CardFace, LoadingStatus } from "../components.tsx";
import { BrassCorners, ConfirmModal, Icon, IconBtn, Modal, ProfileTag, SettingsModal, portraitFor, type SettingsProps } from "../hud.tsx";
import { BOTS } from "../../rating/elo.ts";
import { ready, BOOM_SHEET } from "../preload.ts";
import { MoveLimitError, safeError } from "../../errors.ts";
import type { RankedMatch } from "../../chain/rankedMatch.ts";
import { boxOf, caption, clearFx, crosshair, destroy, dimIn, dust, flip, fly, ghost, nextFrame, pulseRing, rankShield, scorch, slide, smokeAt, stageLayout, vsEmblem, wait } from "../fx.ts";
import { useCardDrag } from "../drag.ts";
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
  /** A ranked match stopped at the referee's move limit: back to the choice of battlegrounds. */
  onStopped?: () => void;
}

/** How long the table stays on the final position before the result screen comes up. */
const RESULT_BEAT = 1400;

function dirLabel(from: number, to: number): string {
  const dc = (to % BOARD_W) - (from % BOARD_W);
  const dr = Math.floor(to / BOARD_W) - Math.floor(from / BOARD_W);
  if (dr === 0) return dc < 0 ? DIRS[0] : DIRS[1];
  return dr < 0 ? DIRS[2] : DIRS[3];
}
const img = cardImg;
/** A tiny stable tilt per card, so the hand looks dealt rather than printed on a grid. */
const tilt = (id: number | string) => {
  const n = typeof id === "number" ? id : String(id).split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  return `${(((n * 7919) % 17) - 8) * 0.14}deg`;
};

/** What the rank shield says: the strength number, or HQ and B for the two cards that have none. */
const shieldText = (p: Piece) => (p.t === "flag" ? "HQ" : p.t === "bomb" ? "B" : String(RANK_VALUE[p.t]));

/** Where the hover look at a card goes: beside its square where there is room, never off the screen. */
function placeInspect(box: { x: number; y: number; w: number; h: number }): CSSProperties {
  const w = Math.round(Math.max(86, Math.min(118, window.innerHeight * 0.115)));
  const h = Math.round(w * 1.5) + 30; // the card and its name label underneath
  // docked in the strip under the board, tracking the hovered column: it never covers the tiles
  const top = Math.max(window.innerHeight - h - 10, 56);
  const x = Math.round(Math.min(window.innerWidth - w - 10, Math.max(10, box.x + box.w / 2 - w / 2)));
  return { left: x, top: Math.round(top), width: w };
}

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
  /** `settle` records the result on Starknet once the result screen is already up (ranked and on-chain battles). */
  onEnd: (outcome: ReturnType<typeof battleOutcome>, state: BattleState, txHash?: string, settle?: () => Promise<string | undefined>) => void;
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
  const [briefed, setBriefed] = useState(false);
  const [peeks, setPeeks] = useState<Set<string>>(new Set());
  const peeksRef = useRef(peeks);
  peeksRef.current = peeks;
  const [dealing, setDealing] = useState(true);
  const [shake, setShake] = useState(false);
  const [inspect, setInspect] = useState<Piece | null>(null);
  const [inspectAt, setInspectAt] = useState(-1);
  const [hint, setHint] = useState("");
  const [turnSide, setTurnSide] = useState<0 | 1>(1);
  const [railOpen, setRailOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | "exit" | "forfeit">(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [objectiveOpen, setObjectiveOpen] = useState(false);
  /** The referee stopped a ranked match at its move limit: the table is closed and says why. */
  const [stalled, setStalled] = useState(false);
  const [fxPath, setFxPath] = useState<{ d: string; cls: string; tx: number; ty: number; rot: number } | null>(null);
  const [status0, setStatus] = useState(""); // what the chain is doing right now
  const [starting, setStarting] = useState(false);
  const boardRef = useRef<HTMLElement>(null);
  const [reveal, setReveal] = useState(false);
  const [say, setSay] = useState("");
  // The table lock. `busy` is the same thing as state, for the screen; the ref is the truth for input, because
  // state only lands on the next render and a second tap can arrive before that.
  const lockRef = useRef(false);
  // A card dropped by drag has already travelled: the first animation of its round is skipped.
  const dragSkip = useRef<[number, number] | null>(null);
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

  useEffect(() => { if (s.phase === "deploy") sound.voice("briefing", 500); }, []);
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
  const look = (p: Piece | null, at: number) => {
    setInspect(p);
    setInspectAt(p ? at : -1);
  };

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

  // ---------- drag (touch and pen only; the mouse keeps tap-to-select) ----------
  const drag = useCardDrag({
    board: boardRef,
    can: (from) => s.phase === "battle" && !s.over && !order && !lockRef.current && viewRef.current[from]?.side === 1 && legalMoves(s, from).length > 0,
    image: (from) => {
      const p = viewRef.current[from];
      return p ? face(p, true) : null;
    },
    accept: (from, to) => legalMoves(s, from).includes(to),
    onDrop: (from, to) => {
      dragSkip.current = [from, to];
      void playRound(from, to);
    },
    onReject: () => setHint("That square is out of reach"),
    onTap: (from) => tapBattle(from),
  });

  // ---------- deploy phase ----------
  const deployTo = (a: number, b: number) => {
    const n = [...viewRef.current];
    [n[a], n[b]] = [n[b], n[a]!];
    viewRef.current = n;
    setView(n);
  };
  const swap = (a: number, b: number): boolean => {
    if (!deploySwap(s, a, b)) {
      setHint("HQ stays on the back row");
      return false;
    }
    deployTo(a, b);
    sound.play("move");
    setHint("");
    return true;
  };
  const tapDeploy = (i: number) => {
    if (lockRef.current || starting) return;
    if (sel === null) {
      setSel(i);
      look(viewRef.current[i], i);
      setHint("");
      return;
    }
    if (i === sel) { setSel(null); return; }
    swap(sel, i);
    setSel(null);
  };

  const deployDrag = useCardDrag({
    board: boardRef,
    offset: HOME_START,
    can: (from) => !starting && !!viewRef.current[from],
    image: (from) => {
      const p = viewRef.current[from];
      return p ? face(p, true) : null;
    },
    accept: () => true,
    onDrop: (a, b) => { swap(a, b); setSel(null); },
    onReject: () => undefined,
    onTap: (from) => tapDeploy(from),
  });

  const doReshuffle = () => {
    autoDeploy(s);
    viewRef.current = [...s.board];
    setView(viewRef.current);
    setSel(null);
    look(null, -1);
    sound.play("move");
    setHint("");
    setDealing(true);
    setTimeout(() => setDealing(false), 900);
  };

  const doLock = async () => {
    if (lockRef.current) return;
    lockRef.current = true;
    if (remote) {
      setSel(null);
      look(null, -1);
      setHint("");
      setStarting(true);
      try {
        await remote.start(s, setStatus);
      } catch (e) {
        console.error("Could not start the match", e);
        setHint(safeError(e));
        lockRef.current = false;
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
    look(null, -1);
    sound.play("attack");
    sound.voice("start", 500);
    if (foe) setSay(foe.open);
    setHint("");
    // Ranked: the match server draws the battleground, so the chip may now name another one
    if (remote && s.mission !== config.mission) setHint(`Battleground drawn: ${meta.name} · ${SHORT_TASK[s.mission]}`);
    setDealing(true);
    setTimeout(() => setDealing(false), 1700);
    lockRef.current = false;
    bump();
  };

  const doForfeit = () => {
    if (endedRef.current || s.phase !== "battle") return;
    endedRef.current = true;
    setConfirm(null);
    s.over = "defeat";
    s.overReason = "You forfeited the engagement";
    sound.play("defeat");
    setOver(true);
    // The result is on screen at once; the forfeit is recorded on Starknet underneath
    setTimeout(() => onEnd(battleOutcome(s), s, undefined, remote ? () => remote.abandon() : undefined), 900);
  };

  // ---------- animations on the table ----------
  const animateMove = async (from: number, to: number) => {
    const p = viewRef.current[from];
    const fb = tileBox(from);
    const tb = tileBox(to);
    const place = () => setV((n) => {
      n[to] = n[from];
      n[from] = null;
    });
    const dragDropped = dragSkip.current?.[0] === from && dragSkip.current[1] === to;
    dragSkip.current = null;
    if (dragDropped) {
      if (tb) dust(tb, 0.8);
      sound.play("move");
      place();
      await nextFrame();
      await nextFrame();
      return;
    }
    if (hud.settings.anim === false) {
      sound.play("move");
      place();
      await wait(110);
      return;
    }
    if (!p || !fb || !tb) {
      place();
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
    // The enemy's card travels slower than yours: the eye has to find where it came from and where it landed.
    const dist = Math.hypot(tb.x - fb.x, tb.y - fb.y);
    await slide(g, tb, p.side === 0 ? { ms: Math.min(820, 460 + dist * 0.8), lift: 1.14 } : undefined);
    setV((n) => {
      n[to] = p;
    });
    await nextFrame();
    await nextFrame();
    g.remove();
    await wait(p.side === 0 ? 160 : 90);
  };

  /**
   * The enemy's beat, before any enemy move of a round: its square pulses, the square it goes for is bracketed,
   * the arrow of its path is drawn, and a line says what is coming. The card then makes the journey it just
   * announced, so the player sees where it started and what it is after.
   */
  const enemyBeat = async (e: BattleEvent) => {
    const from = e.from!, to = e.to!;
    const clash = e.type === "clash";
    setTurnSide(0);
    setHint(clash ? "The enemy attacks!" : "The enemy is moving…");
    sound.play("warn");
    setFxPath(shaft(from, to, "trailfoe"));
    const fb = tileBox(from), tb = tileBox(to);
    const stopRing = fb ? pulseRing(fb, "foe") : null;
    const stopCross = clash && tb ? crosshair(tb) : null;
    if (fb) tileEl(from)?.classList.add("casting");
    await wait(clash ? 900 : 640);
    stopRing?.();
    stopCross?.();
    tileEl(from)?.classList.remove("casting");
  };

  /**
   * A clash. The attacker rises out of its square onto a stage in the middle of the screen and the card it goes
   * for rises a moment later, face to face with a VS between them. Anything hidden turns over at the same moment,
   * so both ranks are public, the shields land, and a caption names the result. The loser breaks apart, the
   * winner flies back to its square (enemy cards turn face down again: nothing is marked, players remember what
   * they saw). With animations off the same information is shown on the stage without any flight, flip or blast.
   * Tapping anywhere cuts the pauses short.
   */
  const animateClash = async (e: BattleEvent) => {
    await ready(BOOM_SHEET);
    const A = e.attacker!, D = e.defender!;
    const from = e.from!, to = e.to!;
    const fb = tileBox(from), tb = tileBox(to);
    const animOn = hud.settings.anim !== false;
    const winner = e.result === "a" ? A : e.result === "d" ? D : null;
    const foeAttack = A.side === 0;
    const settle = () => {
      const live = winner && s.board[to]?.id === winner.id ? s.board[to] : winner;
      setV((n) => {
        n[from] = null;
        n[to] = live;
      });
    };
    if (!fb || !tb) {
      settle();
      return;
    }
    const bomb = D.t === "bomb";
    // Commander voice: your officer falls, or you take an enemy card (an officer loss outranks a capture)
    const mineLost = (e.result === "a" && D.side === 1 ? D : e.result === "d" && A.side === 1 ? A : e.result === "both" ? (A.side === 1 ? A : D) : null);
    const iWon = (e.result === "a" && A.side === 1) || (e.result === "d" && D.side === 1);
    const clashVoice = () => {
      if (mineLost && (mineLost.t === "marshal" || mineLost.t === "general")) sound.voice("officer");
      else if (iWon) sound.voice("capture");
    };
    const aSeen = isShown(A), dSeen = isShown(D);
    const tone = (p: Piece) => (p.side === 1 ? "mine" : "foe") as "mine" | "foe";
    const st = stageLayout();
    let skipped = false;
    const onTap = () => { skipped = true; };
    window.addEventListener("pointerdown", onTap);
    const pause = (ms: number) => (skipped ? Promise.resolve() : wait(ms));

    // what the caption says once it is over
    const special = bomb ? (e.result === "a" ? "Bomb defused" : "BOOM. It was a bomb")
      : A.t === "spy" && e.result === "a" && (D.t === "marshal" || D.t === "general") ? "Spy strike" : "";
    const lost = e.result === "a" ? D : A;
    const line = special
      || (D.t === "flag" ? e.msg! : e.result === "both" ? "Both cards fall" : `${RANK_NAME[lost.t]} has been defeated`);
    const revealed = [!aSeen ? A : null, !dSeen ? D : null].filter((p): p is Piece => !!p);
    const revealLine = revealed.length
      ? `${revealed.map((p) => RANK_NAME[p.t]).join(" and ")} revealed!`
      : `${RANK_NAME[A.t]} vs ${RANK_NAME[D.t]}`;
    // who is who, with the side named, so "The enemy Scout attacks your Miner" needs no guessing
    const who = (p: Piece, seen: boolean) => p.side === 1
      ? `your ${seen ? RANK_NAME[p.t] : "card"}`
      : `the enemy ${seen ? RANK_NAME[p.t] : "hidden card"}`;
    const lead = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

    const ga = ghost(fb, face(A, animOn ? aSeen : true));
    const gd = ghost(tb, face(D, animOn ? dSeen : true));
    ga.style.rotate = tilt(A.id);
    gd.style.rotate = tilt(D.id);
    if (A.k) ga.dataset.k = "▲".repeat(Math.min(A.k, 3));
    if (D.k) gd.dataset.k = "▲".repeat(Math.min(D.k, 3));
    ga.classList.add("stage", tone(A));
    gd.classList.add("stage", tone(D));
    setV((n) => {
      n[from] = null;
      n[to] = null;
    });
    await nextFrame();
    await nextFrame();
    const dimmer = dimIn();
    setReveal(true);

    try {
      if (!animOn) {
        // calm version: both cards face up on the stage, shields shown, a caption, a moment to read it
        ga.style.cssText += `;left:${st.a.x}px;top:${st.a.y}px;width:${st.a.w}px;height:${st.a.h}px;rotate:0deg`;
        gd.style.cssText += `;left:${st.d.x}px;top:${st.d.y}px;width:${st.d.w}px;height:${st.d.h}px;rotate:0deg`;
        rankShield(ga, shieldText(A), tone(A), false);
        rankShield(gd, shieldText(D), tone(D), false);
        ga.classList.add(e.result === "a" ? "win" : e.result === "d" ? "lose" : "draw");
        gd.classList.add(e.result === "d" ? "win" : e.result === "a" ? "lose" : "draw");
        const cap = caption(st.capY, `${RANK_NAME[A.t]} attacks ${RANK_NAME[D.t]}: ${line}`);
        sound.play("attack");
        clashVoice();
        await pause(1300);
        void cap.remove();
        await dimmer.out();
        setReveal(false);
        settle();
        await nextFrame();
        await nextFrame();
        return;
      }

      // 1. lift: the attacker rises first, the card it is after a beat later
      sound.play("move");
      ga.style.rotate = "0deg";
      gd.style.rotate = "0deg";
      await Promise.all([
        fly(ga, st.a, foeAttack ? 480 : 340),
        wait(foeAttack ? 220 : 120).then(() => fly(gd, st.d, 320)),
      ]);

      // 2. face-off: VS, a caption, hidden cards tremble, a low pulse
      const vs = vsEmblem(st.vs);
      const cap = caption(st.capY, `${lead(who(A, aSeen))} attacks ${who(D, dSeen)}…`);
      if (!aSeen) ga.classList.add("charge");
      if (!dSeen) gd.classList.add("charge");
      sound.play("pulse");
      await pause(foeAttack ? 620 : 430);

      // 3. impact and reveal: hidden cards turn over together, then the rank shields land
      sound.play("attack");
      setShake(true);
      setTimeout(() => setShake(false), 320);
      const turns: Promise<void>[] = [];
      if (!aSeen) turns.push(flip(ga, face(A, true), { ms: 440, scale: 1 }));
      if (!dSeen) turns.push(flip(gd, face(D, true), { ms: 440, scale: 1 }));
      if (turns.length) {
        sound.play("flip");
        await Promise.all(turns);
      }
      ga.classList.remove("charge");
      gd.classList.remove("charge");
      rankShield(ga, shieldText(A), tone(A));
      rankShield(gd, shieldText(D), tone(D));
      sound.play("rank");
      cap.set(revealLine);
      await pause(620);

      // 4. verdict: the winner glows, the loser dims, the caption says what happened
      ga.classList.add(e.result === "a" ? "win" : e.result === "d" ? "lose" : "draw");
      gd.classList.add(e.result === "d" ? "win" : e.result === "a" ? "lose" : "draw");
      cap.set(line);
      clashVoice();
      if (special) {
        sound.play("boomlow");
        setShake(true);
        setTimeout(() => setShake(false), 320);
      }
      await pause(special ? 700 : 560);

      // 5. the loser breaks apart where it stands
      const blast = (bomb ? 2.5 : e.result === "both" ? 2.1 : 1.8) * 0.8;
      if (bomb || e.result === "both") {
        setTimeout(() => {
          sound.play("explosion");
          sound.play("boomlow");
        }, 430);
      }
      vs.remove();
      setTimeout(() => void cap.remove(), 380);
      setTimeout(() => void dimmer.out(), 220);
      const breaking: Promise<void>[] = [];
      if (e.result === "d" || e.result === "both") breaking.push(destroy(ga, { blast }));
      if (e.result === "a" || e.result === "both") breaking.push(destroy(gd, { blast, fire: !(bomb && e.result === "a") }));
      if (bomb && e.result === "d") scorch(tb); // the bomb itself stays, blackened
      await Promise.all(breaking);
      setReveal(false);
      const fallen = [e.result !== "a" ? A : null, e.result !== "d" ? D : null]
        .find((p) => p && (p.t === "marshal" || p.t === "general"));
      if (foe && fallen) setSay(fallen.side === 0 ? foe.hurt : foe.gloat);

      // 6. the winner flies back to the square; enemy cards turn face down again
      const wg = e.result === "a" ? ga : e.result === "d" ? gd : null;
      if (wg && winner) {
        wg.querySelectorAll(".fx-shield").forEach((x) => x.remove());
        wg.classList.remove("stage", "mine", "foe", "win");
        await fly(wg, tb, winner.side === 0 ? 460 : 300);
        wg.style.rotate = tilt(winner.id);
        dust(tb, 0.6);
        if (!isShown(winner)) await flip(wg, face(winner, false), { scale: 1 });
      }
      settle();
      await nextFrame();
      await nextFrame();
      await wait(280); // a beat on the table before the next move
    } finally {
      window.removeEventListener("pointerdown", onTap);
      setReveal(false);
      ga.remove();
      gd.remove();
    }
  };

  // ---------- the full round ----------
  const playRound = async (from: number, to: number) => {
    if (lockRef.current || s.phase !== "battle" || s.over) return;
    lockRef.current = true;
    try {
      let evs: BattleEvent[];
      if (remote) {
        setBusy(true);
        setSel(null);
        look(null, -1);
        setHint("");
        setTurnSide(0);
        setStatus("Enemy is thinking…");
        try {
          evs = await remote.play(s, from, to);
        } catch (e) {
          // show the board as the chain game has it, and let the player carry on
          viewRef.current = [...s.board];
          setView(viewRef.current);
          console.error("Could not complete the move", e);
          if (e instanceof MoveLimitError) {
            // the referee's whistle: nothing more can be played, so the table says so instead of going quiet
            setBusy(false);
            setStalled(true);
            return;
          }
          setHint(safeError(e));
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
      look(null, -1);
      setFxPath(null);
      let announced = false; // one enemy beat per round
      for (const e of evs) {
        const actor = e.type === "move" ? viewRef.current[e.from!]?.side ?? 1
          : e.type === "clash" ? e.attacker!.side
          : null;
        if (actor === 0 && !announced && hud.settings.anim !== false) {
          announced = true;
          await enemyBeat(e);
        }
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
        // The result is shown now. Starknet records it afterwards, while the result screen is already up.
        sound.play(s.over === "victory" ? "victory" : "defeat");
        if (s.over === "victory") sound.voice("victory", 700);
        await wait(380);
        setOver(true);
        await wait(RESULT_BEAT); // every card turns face up, then a beat to read the final position
        onEnd(battleOutcome(s), s, undefined, remote ? () => remote.settle() : undefined);
        return;
      }
      if (s.last) setFxPath(shaft(s.last[0], s.last[1], `trail${s.lastBy ? "" : "foe"}`));
      setHint("");
      setBusy(false);
      bump();
    } finally {
      lockRef.current = false;
    }
  };

  // ---------- battle phase taps ----------
  const tapBattle = (i: number) => {
    if (lockRef.current) return;
    if (order) return tapOrderTarget(i);
    const p = view[i];
    if (sel !== null && legalMoves(s, sel).includes(i)) {
      void playRound(sel, i);
      return;
    }
    if (p && p.side === 1) {
      setSel(i === sel ? null : i);
      look(i === sel ? null : p, i);
      setHint(p.t === "flag" ? "HQ never moves" : legalMoves(s, i).length ? "" : "No open square next to it");
    } else {
      setSel(null);
      look(p && isShown(p) ? p : null, i);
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

  // ---------- objective and progress ----------
  const turnNo = Math.min(s.turns + 1, s.limit ?? Infinity);
  const turnsLeft = s.limit ? Math.max(0, s.limit - s.turns) : null;
  const progress =
    s.mission === "railyard"
      ? `Tower ${s.control[1]}/${KOH_TARGET} · enemy ${s.control[0]}`
      : s.mission === "enemycommand"
        ? `Depots ${s.depotsWrecked}/2`
        : s.mission === "nightstorm"
          ? s.rain ? "Rain · Scouts grounded" : "Clear · Scouts run"
          : s.mission === "extraction"
            ? s.board.some((p) => p?.vip) ? "Escort the General" : "General lost"
            : "";
  const starNow = {
    objective: s.over === "victory",
    officers: !s.officersLost,
    turns: s.turns + 1 < 15,
  };

  const focus = sel ?? drag.dragging;
  const moves = focus !== null && s.phase === "battle" && !busy ? legalMoves(s, focus) : [];
  const extBand = s.mission === "extraction" ? EXT_BAND : [];

  const bot = BOTS.find((b) => b.id === config.profile) ?? BOTS[0];
  const foeActive = s.phase === "battle" && !over && busy && turnSide === 0;
  const meActive = s.phase === "battle" && !over && !(busy && turnSide === 0);

  /** The referee stopped the match: release it on Starknet and leave the table. */
  const leaveStalled = () => {
    if (remote) void remote.abandon().catch(() => undefined);
    if (hud.onStopped) hud.onStopped();
    else hud.onExit(false);
  };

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
      {objectiveOpen && (
        <Modal title="Objective" onClose={() => setObjectiveOpen(false)}>
          <div className="obj-card">
            <span className="oc-kicker">{hud.ranked ? "Ranked match" : "Battle task"}</span>
            <h3>{meta.name}</h3>
            <p className="oc-task">{meta.objective}</p>
            <p className="oc-rule">{MISSION_RULES[s.mission].win}</p>
            <p className="oc-rule lose">{MISSION_RULES[s.mission].lose}</p>
            {hud.ranked && !s.limit && <p className="oc-rule">Ranked matches have a move limit. Take the objective before the referee stops the match.</p>}
            {(progress || s.limit) && (
              <div className="oc-progress">
                {progress && <span>{progress}</span>}
                {s.limit && <span>Turn limit {s.limit} · {s.over ? "time is up" : `${Math.min(s.limit, turnsLeft!)} turn${turnsLeft === 1 ? "" : "s"} left`}</span>}
              </div>
            )}
            <ul className="oc-stars" aria-label="Star tasks">
              {STAR_TASKS.map((t) => {
                const state = t.id === "objective" ? (s.over === "victory" ? "earned" : "scored on a win")
                  : t.id === "officers" ? (s.officersLost ? "lost" : "still intact")
                    : (s.turns + 1 < 15 ? `on track · turn ${s.turns + 1}` : "gone");
                return (
                  <li key={t.id} className={starNow[t.id] ? "ok" : "off"}>
                    <b>{starNow[t.id] ? "★" : "☆"} {t.label}</b>
                    <span>{t.how} <em>{state}.</em></span>
                  </li>
                );
              })}
            </ul>
            <p className="oc-note">Each task you hold when the battle is won is a star on the report.</p>
            <Brass kind="big" onClick={() => setObjectiveOpen(false)}>Back to the battle</Brass>
          </div>
        </Modal>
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
          onConfirm={() => doForfeit()}
        />
      )}
      {stalled && (
        <Modal title="Move limit reached" onClose={leaveStalled}>
          <div className="obj-card">
            <span className="oc-kicker">Ranked match</span>
            <h3>The referee stopped the match</h3>
            <p className="oc-task">Ranked matches are played to a move limit, and this one reached it on turn {s.turns}.</p>
            <p className="oc-rule">A stopped match cannot be recorded, so it counts for nothing. Leave the table and start a new one.</p>
            <Brass kind="big" onClick={leaveStalled}>Leave the table</Brass>
          </div>
        </Modal>
      )}
    </>
  );

  // ---------- deploy: only your two rows, on the table ----------
  if (s.phase === "deploy") {
    return (
      <div className="screen wide deploy-screen" id="battle-screen" onPointerDown={() => { if (dealing) setDealing(false); }}>
        <div className="hud-top"><div />{hudRight}</div>
        <div className="deploy-stage" aria-busy={starting}>
          <div className="board-wrap deploy-wrap" {...deployDrag.handlers}>
            <BrassCorners />
            {!briefed && (
              <div className="brief-pop" role="dialog" aria-modal="true" aria-label="Your objective">
                <div>
                  <p>Your objective</p>
                  <h2>{MISSIONS[s.mission].objective}</h2>
                  <p>
                    {hud.ranked
                      ? "Ranked. The battleground is drawn when you deploy and named on the battle chip. Enemy cards stay hidden until they clash."
                      : "Enemy cards stay hidden until they clash. Arrange your army, then deploy."}
                  </p>
                  <Brass kind="big" onClick={() => setBriefed(true)}>Got it</Brass>
                </div>
              </div>
            )}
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
                    onClick={() => { if (!deployDrag.swallowed()) tapDeploy(i); }}
                    style={{ ["--rot" as string]: p ? tilt(p.id) : undefined, ["--d" as string]: `${k * 35}ms`, cursor: "grab" }}
                  />
                );
              })}
            </section>
          </div>
          {starting
            ? <LoadingStatus label="Preparing for battle" />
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
  const inspectStyle = inspect && inspectAt >= 0 ? (() => {
    const b = tileBox(inspectAt);
    return b ? placeInspect(b) : undefined;
  })() : undefined;
  return (
    <div className={`screen wide table-battle cmd${shake ? " shake" : ""}${reveal ? " reveal" : ""}`} id="battle-screen">
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />

      <div className="hud-top">
        <button className="mission-chip obj-chip" onClick={() => setObjectiveOpen(true)} aria-haspopup="dialog" title="Objective and star tasks">
          <b>{meta.name}</b>
          <span className="oc-task">{SHORT_TASK[s.mission]}</span>
          <span className={turnsLeft !== null && turnsLeft <= 5 ? "urgent" : ""}>
            Turn {turnNo}{s.limit ? ` of ${s.limit}` : ""}{turnsLeft !== null && !s.over ? ` · ${turnsLeft === 1 ? "last turn" : `${turnsLeft} left`}` : ""}
          </span>
          {progress && <span className="oc-status">{progress}</span>}
        </button>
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
              look(null, -1);
              setHint(
                o === "intel" ? "Tap an enemy card"
                  : o === "smoke" ? "Tap an empty square"
                    : "Tap an empty back-row square",
              );
            }}
          >
            <img src={`/assets/army/order_${o}.svg`} alt="" aria-hidden="true" />
            <span className="ord-txt"><b>{ORDER_INFO[o].name}</b><small>{ORDER_INFO[o].text}</small></span>
            <em>{ORDER_COST[o]}</em>
          </button>
        ))}
      </div>}

      <ProfileTag tone="me" name={hud.name} art={portraitFor(hud.name, bot.id)} active={meActive} cp={remote ? undefined : s.cp} />

      <div className="mid">
        <div
          className="board-wrap table-board"
          onPointerDown={(ev) => {
            if (dealing) setDealing(false);
            drag.handlers.onPointerDown(ev);
          }}
          onPointerMove={(ev) => {
            drag.handlers.onPointerMove(ev);
            if (ev.pointerType !== "mouse" || sel !== null || busy || drag.dragging !== null) return;
            const el = (ev.target as HTMLElement).closest?.("#board .c");
            if (!el || !boardRef.current) { look(null, -1); return; }
            const idx = Array.prototype.indexOf.call(boardRef.current.children, el);
            const p = viewRef.current[idx];
            look(p && (p.side === 1 || peeks.has(p.id) || over) ? p : null, idx);
          }}
          onPointerUp={drag.handlers.onPointerUp}
          onPointerCancel={drag.handlers.onPointerCancel}
          onPointerLeave={() => { if (sel === null && drag.dragging === null) look(null, -1); }}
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
                p && !show && p.moved ? "tell-moved" : "",
                !p && s.gifts?.includes(i) ? " gift" : "",
              ].filter(Boolean).join(" ");
              return (
                <CardFace
                  key={i}
                  p={isHz ? null : p}
                  show={show}
                  className={cls}
                  dataK={p && p.k ? "▲".repeat(Math.min(p.k, 3)) : undefined}
                  dataDir={moves.includes(i) && focus !== null ? dirLabel(focus, i) : undefined}
                  ariaLabel={p ? (show ? RANK_NAME[p.t] : p.moved ? "Hidden enemy card, has moved" : "Hidden enemy card") : isHz ? "Crate" : `Empty, column ${(i % BOARD_W) + 1}, row ${Math.floor(i / BOARD_W) + 1}`}
                  onClick={() => {
                    if (drag.swallowed() || over || busy || lockRef.current) return;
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
        {(status0 || hint) && <p id="hint" className={status0 ? "chain" : ""}>{status0 || hint}</p>}
      </div>

      {/* the big look at a hovered card: beside its square, never cut off */}
      <div className={`inspect${inspect ? " on" : ""}`} style={inspectStyle} aria-hidden={!inspect}>
        {inspect && (
          <>
            <i style={{ backgroundImage: `url(${img(inspect.t)})` }} />
            <span>{RANK_NAME[inspect.t]}</span>
          </>
        )}
      </div>

      {/* trail of the last move, drawn before the enemy's card travels */}
      <svg id="fx" aria-hidden="true">
        {fxPath && (
          <path className={fxPath.cls} d={fxPath.d} transform={`translate(${fxPath.tx} ${fxPath.ty}) rotate(${fxPath.rot})`} />
        )}
      </svg>
      {modals}
    </div>
  );
}
