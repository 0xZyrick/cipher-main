// Battle screen: deploy, orders, the animated clash overlay, board reveal and report.
// Renders a staged `view` of the board while the engine state advances instantly.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  autoDeploy, battleOutcome, canOrder, createBattle, deploySwap, lockFormations,
  useAirdrop, useIntel, useSmokeOrder, tryMove,
} from "../../game/engine.ts";
import { legalMoves } from "../../game/board.ts";
import { EXT_BAND, HOME_START, ORDER_COST, TOWER } from "../../game/board.ts";
import { MISSIONS } from "../../game/missions.ts";
import { BOARD_W, RANK_NAME } from "../../game/ranks.ts";
import { sound } from "../../audio/sound.ts";
import { Brass, CardFace, Plate, Sheet } from "../components.tsx";
import type { BattleConfig, BattleEvent, BattleState, Board, OrderId, Piece } from "../../game/types.ts";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const DIRS = ["◀", "▶", "▲", "▼"];

function dirLabel(from: number, to: number): string {
  const dc = (to % BOARD_W) - (from % BOARD_W);
  const dr = Math.floor(to / BOARD_W) - Math.floor(from / BOARD_W);
  if (dr === 0) return dc < 0 ? DIRS[0] : DIRS[1];
  return dr < 0 ? DIRS[2] : DIRS[3];
}

interface ClashView {
  a: Piece;
  d: Piece;
  result: "a" | "d" | "both";
  msg: string;
  bomb: boolean;
}

export function Battle({ config, onEnd, tutorial }: {
  config: BattleConfig;
  onEnd: (outcome: ReturnType<typeof battleOutcome>, state: BattleState) => void;
  tutorial?: boolean;
}) {
  const sRef = useRef<BattleState | null>(null);
  if (sRef.current === null) sRef.current = createBattle(config);
  const s = sRef.current;

  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [view, setView] = useState<Board>([...s.board]);
  const [sel, setSel] = useState<number | null>(null);
  const [order, setOrder] = useState<OrderId | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [peeks, setPeeks] = useState<Set<string>>(new Set());
  const [clash, setClash] = useState<ClashView | null>(null);
  const [manual, setManual] = useState(false);
  const [boom, setBoom] = useState<null | { id: number; big: boolean }>(null);
  const [hint, setHint] = useState("Tap two of your cards to swap them, then enter game play.");
  const [fxPath, setFxPath] = useState<{ d: string; cls: string; tx: number; ty: number; rot: number } | null>(null);
  const boardRef = useRef<HTMLElement>(null);
  const endedRef = useRef(false);

  const meta = MISSIONS[s.mission];

  // ---------- fx arrows ----------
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
    return {
      cls: c,
      d: `M0 -5L${L - 28} -12V-24L${L} 0L${L - 28} 24V12L0 5Z`,
      tx: a, ty: b, rot: ang,
    };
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
      const t = setTimeout(() => peek(tiles.map((i) => s.board[i])), 1200);
      return () => clearTimeout(t);
    }
  }, [s.reconPeek.length, s, peek]);

  // turn plates + rain body classes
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
      return;
    }
    if (deploySwap(s, sel, i)) {
      setView((v) => {
        const n = [...v];
        [n[sel], n[i]] = [n[i], n[sel]];
        return n;
      });
      sound.play("move");
    } else {
      setHint("Your HQ stays on the back row.");
    }
    setSel(null);
  };

  const doAutoDeploy = () => {
    autoDeploy(s);
    setView([...s.board]);
    setSel(null);
    sound.play("move");
  };

  const doLock = () => {
    lockFormations(s);
    setView([...s.board]);
    setSel(null);
    sound.play("attack");
    setHint("Tap a card, then follow the arrows.");
    bump();
  };

  // ---------- clash animation ----------
  const showClash = async (e: BattleEvent) => {
    const bomb = e.defender!.t === "bomb";
    setClash({ a: e.attacker!, d: e.defender!, result: e.result!, msg: e.msg!, bomb });
    await wait(450);
    (document.getElementById("clash") as HTMLElement).classList.add("impact");
    document.body.classList.add("shake");
    // bombs and mutual kills get the full blast; plain wins get a gunshot and a small flash
    const big = bomb || e.result === "both";
    setBoom({ id: Date.now(), big });
    if (big) {
      sound.play("explosion");
      sound.play("boomlow");
    } else {
      sound.play("attack");
    }
    setTimeout(() => document.body.classList.remove("shake"), big ? 700 : 480);
    await wait(big ? 2100 : 1500); // let the blast play out before anything else happens
    const el = document.getElementById("clash");
    if (el) el.classList.remove("impact");
    // burn the loser(s)
    const losers = document.querySelectorAll("#clash .duel i");
    if (e.result === "d" && losers[0]) losers[0].classList.add("out");
    if (e.result === "a" && losers[1]) losers[1].classList.add("out");
    if (e.result === "both") { losers[0]?.classList.add("out"); losers[1]?.classList.add("out"); }
    await wait(950);
    setClash(null);
    setBoom(null);
    await wait(750); // breathing room before the next move is played
  };

  // ---------- the full round ----------
  const playRound = async (from: number, to: number) => {
    const evs = tryMove(s, from, to);
    if (!evs.length) return;
    setBusy(true);
    setSel(null);
    setOrder(null);
    for (const e of evs) {
      if (e.type === "move") {
        const sh = shaft(e.from!, e.to!, "live");
        setFxPath(sh);
        await wait(450);
        setFxPath(null);
        setView((v) => {
          const n = [...v];
          n[e.from!] = null;
          n[e.to!] = s.board[e.to!];
          return n;
        });
        sound.play("move");
        await wait(150);
      } else if (e.type === "clash") {
        setView((v) => {
          const n = [...v];
          n[e.from!] = null;
          return n;
        });
        await wait(120);
        await showClash(e);
        setView((v) => {
          const n = [...v];
          n[e.to!] = s.board[e.to!];
          return n;
        });
      } else if (e.type === "hold") {
        await wait(350);
        setView((v) => [...v]);
        await wait(250);
      } else if (e.type === "spot") {
        peek([s.board[e.to!]]);
        setHint(`Reconnaissance: a card near your ${RANK_NAME[s.board[e.to!]?.t ?? "scout"]} is revealed.`);
      } else if (e.type === "rain") {
        setHint(e.raining ? "The storm breaks — Scouts are grounded." : "The rain passes — Scouts run again.");
        await wait(600);
      }
    }
    if (s.over && !endedRef.current) {
      endedRef.current = true;
      sound.play(s.over === "victory" ? "victory" : "defeat");
      await wait(400);
      setOver(true);
      await wait(2000); // board reveal flip, then a beat to read the final position
      setBusy(false);
      onEnd(battleOutcome(s), s);
      return;
    } else {
      // dashed trail of the last move
      if (s.last) {
        const sh = shaft(s.last[0], s.last[1], `trail${s.lastBy ? "" : "foe"}`);
        setFxPath(sh);
      }
      setHint("Tap a card, then follow the arrows.");
    }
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
      setHint(p.t === "flag" ? "Your HQ never moves — defend it." : "Tap a highlighted square to move or attack.");
    } else {
      setSel(null);
    }
  };

  // ---------- orders ----------
  const tapOrderTarget = (i: number) => {
    if (order === "intel") {
      const p = useIntel(s, i);
      if (p) {
        peek([p]);
        setHint(`Intercept: ${RANK_NAME[p.t]} revealed. The enemy does not know you saw it.`);
        sound.play("move");
      }
    } else if (order === "smoke") {
      if (useSmokeOrder(s, i)) {
        setHint("Smoke deployed — the square is blocked for two turns.");
        sound.play("move");
      }
    } else if (order === "drop") {
      const p = useAirdrop(s, i);
      if (p) {
        setView((v) => {
          const n = [...v];
          n[i] = p;
          return n;
        });
        setHint(`Airdrop: your ${RANK_NAME[p.t]} is back in the line.`);
        sound.play("move");
      }
    }
    setOrder(null);
    bump();
  };

  const candidate = s.lost.find((q) => q.side === 1 && ["spy", "scout", "miner"].includes(q.t));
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

  const capturedN = s.lost.filter((p) => p.side === 0);
  const lostN = s.lost.filter((p) => p.side === 1);
  const turnLabel = over ? "Engagement over" : s.phase === "deploy" ? "Set line" : busy ? "Enemy" : "Your turn";

  return (
    <div className="screen wide" id="battle-screen">
      {/* left rail: the mission, then what you can do */}
      <div className="rail rail-l">
        <Sheet id="mission-sheet">
          <h3>{meta.name}</h3>
          <p>{meta.objective}</p>
          <div className="meta-row">
            <span>Turn <b>{s.turns + 1}</b></span>
            <span>CP <b>{s.cp}</b></span>
            {status && <span>{status}</span>}
          </div>
        </Sheet>
        {s.phase === "battle" && (
          <div className="orders-col">
            {(["intel", "smoke", "drop"] as OrderId[]).map((o) => (
              <Brass
                key={o}
                kind="order"
                disabled={busy || !!over || !canOrder(s, o)}
                onClick={() => {
                  setOrder(o === order ? null : o);
                  setSel(null);
                  setHint(
                    o === "intel" ? "Tap an enemy card to see it (2 CP)."
                      : o === "smoke" ? "Tap an empty square to block it (3 CP)."
                        : `Tap an empty back-row square (4 CP)${candidate ? `, returns your ${RANK_NAME[candidate.t]}` : ""}.`,
                  );
                }}
              >
                <img className="order-ico" src={`/assets/order_${o}.webp`} alt="" aria-hidden="true" />
                <span>{o === "intel" ? "Intercept" : o === "smoke" ? "Smoke" : "Airdrop"}</span>
                <em>{ORDER_COST[o]}</em>
              </Brass>
            ))}
          </div>
        )}
        {s.phase === "deploy" && (
          <div className="actions-col">
            <Brass kind="big" onClick={doLock}>Enter game play</Brass>
            <Brass onClick={doAutoDeploy}>Reshuffle</Brass>
          </div>
        )}
      </div>

      {/* middle: turn plates + board + hint */}
      <div className="mid">
        <div className="plates">
          <Plate on={busy && !over}>Enemy</Plate>
          <Plate on={!busy && !over}>{turnLabel === "Enemy" ? "Your turn" : turnLabel}</Plate>
          <button className="brass alt help" title="Rules" aria-label="Field manual" onClick={() => setManual(true)}>?</button>
        </div>
        <section id="board" ref={boardRef as React.RefObject<HTMLElement>} aria-label="Battlefield">
          {view.map((p, i) => {
            const show = !!p && (p.side === 1 || over || peeks.has(p.id));
            const cls = [
              "c",
              s.hazards.includes(i) ? "hz" : "",
              p ? "p" + (p.side === 1 ? " mine" : "") : "",
              i === sel ? " sel" : "",
              s.last?.includes(i) ? " last" : "",
              moves.includes(i) ? (p ? " hit" : " go") : "",
              extBand.includes(i) ? " ext" : "",
              TOWER.includes(i) && s.mission === "railyard" ? " tower" : "",
              s.smoke?.i === i ? " smoke" : "",
              p && p.vip && s.mission === "extraction" ? " vip" : "",
              p && p.k ? " vet" : "",
            ].filter(Boolean).join(" ");
            const inZone = s.phase === "deploy" && i >= HOME_START;
            return (
              <CardFace
                key={i}
                p={s.hazards.includes(i) ? null : p}
                show={show}
                className={cls + (inZone && p?.side === 1 ? " zone" : "")}
                dataK={p && p.k ? "▲".repeat(Math.min(p.k, 3)) : undefined}
                dataDir={moves.includes(i) ? dirLabel(sel!, i) : undefined}
                ariaLabel={p ? (show ? RANK_NAME[p.t] : "Hidden enemy card") : s.hazards.includes(i) ? "Hazard" : `Empty, column ${(i % BOARD_W) + 1}, row ${Math.floor(i / BOARD_W) + 1}`}
                onClick={() => {
                  if (over || busy) return;
                  if (s.phase === "deploy") { if (p && p.side === 1) tapDeploy(i); return; }
                  tapBattle(i);
                }}
                style={{ cursor: inZone && p?.side === 1 ? "grab" : undefined }}
              />
            );
          })}
        </section>
        <p id="hint">{tutorial && s.phase === "deploy" ? "Guided deployment: " : ""}{hint}</p>
      </div>

      {/* right rail: casualties and log */}
      <div className="rail rail-r">
        <div className="tray">
          <h3>Captured <b>{capturedN.length}</b></h3>
          <div className="stack">
            {capturedN.map((p) => (
              <i key={p.id} style={{ backgroundImage: `url(/assets/card_${p.t}.webp)` }} title={`Enemy ${RANK_NAME[p.t]} fell`} />
            ))}
          </div>
        </div>
        <div className="tray">
          <h3>Losses <b>{lostN.length}</b></h3>
          <div className="stack">
            {lostN.map((p) => (
              <i key={p.id} style={{ backgroundImage: `url(/assets/card_${p.t}.webp)` }} title={`Your ${RANK_NAME[p.t]} fell`} />
            ))}
          </div>
        </div>
        <details className="logbox sheet" open>
          <summary><b>Battle log</b></summary>
          <ul id="log">
            {s.log.length === 0 && <li><span className="none">No contact yet.</span></li>}
            {s.log.map((l, i) => (
              <li key={i}>
                <i style={{ backgroundImage: `url(/assets/card_${l.a}.webp)` }} />
                <b>⚔</b>
                <i style={{ backgroundImage: `url(/assets/card_${l.d}.webp)` }} />
                <span>{l.msg}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>

      {/* fx arrows */}
      <svg id="fx" aria-hidden="true">
        {fxPath && (
          <path
            className={fxPath.cls}
            d={fxPath.d}
            transform={`translate(${fxPath.tx} ${fxPath.ty}) rotate(${fxPath.rot})`}
          />
        )}
      </svg>

      {/* clash overlay */}
      <div id="clash" className={clash ? "show" : ""} role="dialog" aria-label="Combat">
        {clash && (
          <>
            <div className="duel">
              <i style={{ backgroundImage: `url(/assets/card_${clash.a.t}.webp)` }} />
              <i style={{ backgroundImage: `url(/assets/card_${clash.d.t}.webp)` }} />
            </div>
            {boom && (
              <div key={boom.id} className={`blast${boom.big ? " big" : ""}`} aria-hidden="true">
                <span className="fire" />
                <span className="ring" />
                {/* drop your explosion gif at public/assets/bomb.gif; it plays on top of the CSS blast */}
                <img
                  src={`/assets/bomb.gif?${boom.id}`}
                  alt=""
                  onError={(ev) => { (ev.currentTarget as HTMLImageElement).style.display = "none"; }}
                />
              </div>
            )}
            <div id="burst" aria-hidden="true">
              {Array.from({ length: 22 }, (_, n) => (
                <s
                  key={n}
                  style={{
                    ["--a" as string]: `${n * 16.4 + (Math.random() * 10 - 5)}deg`,
                    ["--d" as string]: `${60 + Math.random() * 95}px`,
                    animationDelay: `${Math.random() * 70}ms`,
                  }}
                />
              ))}
            </div>
            <h2 id="res">{clash.msg}</h2>
          </>
        )}
      </div>

      {manual && (
        <dialog open onClick={() => setManual(false)}>
          <h2>Field manual</h2>
          <p>Higher rank wins; ties destroy both. A Spy that strikes a Marshal or General wins. Bombs stop all but Miners.</p>
          <p>HQ and Bombs never move. The HQ starts on your back row. First chevron: +0.5 in a tie. Second: a trait.</p>
          <div className="btn-row"><Brass onClick={() => setManual(false)}>Got it</Brass></div>
        </dialog>
      )}
    </div>
  );
}
