// Debrief: the victory newspaper and the defeat dossier, shared by both modes (D7).
// Stars: primary objective, "No Officers Lost" (D: officers survived), "Under 15 Turns" (D4).
import { Replay } from "./Replay.tsx";
import type { LogLine } from "../../game/types.ts";
import { useEffect, useState } from "react";
import { ready } from "../preload.ts";
import { battleOutcome } from "../../game/engine.ts";
import { sound } from "../../audio/sound.ts";
import type { BattleState } from "../../game/types.ts";
import { Brass } from "../components.tsx";
import { careerFor, titleFor } from "../../campaign/career.ts";

export interface DebriefData {
  victory: boolean;
  turns: number;
  officersLost: boolean;
  stars: number;
  intelNote: string;
  captured: number;
  fell: number;
  reason: string;
  /** Mission name for the headline, e.g. "Coastline". */
  place?: string;
  /** XP before and after this battle, and how it was earned. */
  career?: { before: number; after: number; lines: [string, number][] };
  /** Campaign wins only: where to go next. */
  next?: string;
  log?: LogLine[];
  unlocked?: { name: string; text: string }[];
  /** Ranked only: filled in once the rating is settled. */
  /** Ranked only: link to the Starknet transaction that recorded the result. */
  txUrl?: string;
  rating?: { before: number; after: number; delta: number; opponent: string; promoted: string | null };
}

export function computeStars(state: BattleState): { stars: number; officersLost: boolean } {
  const out = battleOutcome(state);
  let stars = out.victory ? 1 : 0;
  if (out.victory && !out.officersLost) stars += 1;
  if (out.victory && out.turns < 15) stars += 1;
  return { stars, officersLost: out.officersLost };
}

export function Debrief({ data, mode, isFinal, onContinue, onRedeploy, onRetreat, guest, onSignIn }: {
  guest?: boolean;
  onSignIn?: () => void;
  data: DebriefData;
  mode: "normal" | "challenge" | "ranked";
  isFinal?: boolean;
  onContinue: () => void;
  onRedeploy: () => void;
  onRetreat: () => void;
}) {
  const stars = data.victory ? data.stars : 0;
  const place = data.place?.toUpperCase();
  const headline = data.victory
    ? isFinal ? "CAMPAIGN WON" : place ? `${place} SECURED` : "VICTORY"
    : place ? `${place} LOST` : "DEFEAT";
  const sub = `${data.turns} turns · ${data.captured} taken · ${data.fell} lost`;

  // the paper is only dropped once its art is fully decoded
  const art = `/assets/paper_${data.victory ? "victory" : "defeat"}.webp`;
  const [artReady, setArtReady] = useState(false);
  useEffect(() => {
    let live = true;
    void ready(art).then(() => live && setArtReady(true));
    return () => { live = false; };
  }, [art]);

  // the paper lands, the headline is stamped, then each earned medal is stamped in turn
  useEffect(() => {
    if (!artReady) return;
    const times = [560, 900, ...Array.from({ length: stars }, (_, i) => 1150 + i * 220)];
    const ids = times.map((t) => window.setTimeout(() => sound.play("stamp"), t));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [stars, artReady]);

  const [replay, setReplay] = useState(false);
  return (
    <div id="debrief-screen">
      {replay && data.log && <Replay log={data.log} onClose={() => setReplay(false)} />}
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      {artReady && <div className={`paper-debrief ${data.victory ? "victory" : "defeat"}`}>
        <div className="copy">
          <div className={`headline ${data.victory ? "win" : ""}`}>{headline}</div>
          <div className="stat-lines">{sub}</div>
          {mode === "ranked" && (
            <div className={`rating-line${data.rating ? (data.rating.delta >= 0 ? " up" : " down") : ""}`}>
              {data.rating
                ? <>Rating {data.rating.before.toLocaleString("en-US")} → <b>{data.rating.after.toLocaleString("en-US")}</b> ({data.rating.delta >= 0 ? "+" : ""}{data.rating.delta}) vs {data.rating.opponent}</>
                : "Recording rating…"}
              {data.rating?.promoted && <div className="promo">★ Promoted to {data.rating.promoted} ★</div>}
            </div>
          )}
          <ul className="tasks" aria-label="Challenge tasks">
            {[
              ["Objective secured", data.victory],
              ["No officers lost", data.victory && !data.officersLost],
              ["Under 15 turns", data.victory && data.turns < 15],
            ].map(([label, ok]) => (
              <li key={label as string} className={ok ? "ok" : ""}>{ok ? "★" : "☆"} {label as string}</li>
            ))}
          </ul>
          {!data.victory && mode === "challenge" && (
            <div className="intel"><b>Intel:</b> {data.intelNote}</div>
          )}
        </div>
        <img className="seal" src={`/assets/seal_${data.victory ? "victory" : "defeat"}.webp`} alt="" draggable={false} />
        <div className="star-row" aria-label={`${stars} of 3 stars`}>
          {[0, 1, 2].map((i) => (
            <img key={i} className={i < stars ? "star" : "star off"} style={{ animationDelay: `${1.15 + i * 0.22}s` }} src="/assets/star_gold.webp" alt={i < stars ? "star earned" : "no star"} />
          ))}
        </div>
      </div>}
      {data.txUrl && <a className="tx-link" href={data.txUrl} target="_blank" rel="noreferrer">View on Starknet</a>}
      {data.career && <CareerCard c={data.career} />}
      {data.victory && data.next && <div className="next-pill"><span>Next step</span>{data.next}</div>}
      {data.unlocked?.map((r) => <div className="unlock" key={r.name}><b>Unlocked: {r.name}</b><span>{r.text} Active from your next battle, except ranked.</span></div>)}
      {guest && onSignIn && (
        <div className="unlock">
          <b>{data.victory ? "Victory, Commander!" : data.captured >= 9 ? "So close, Commander!" : "Every commander starts somewhere."}</b>
          <span>{data.victory
            ? "A win like that deserves a name. Sign in, then take Ranked and climb the leaderboard."
            : data.captured >= 9
              ? "You had them on the ropes. Sign in, then take Ranked and finish the job."
              : "Sign in, keep building your career, and come back stronger."}</span>
          <Brass onClick={onSignIn}>Sign in with Google</Brass>
        </div>
      )}
      <div className="debrief-actions">
        {!!data.log?.length && <Brass onClick={() => setReplay(true)}>Watch replay</Brass>}
        {data.victory ? (
          <Brass kind="big" onClick={onContinue}>{isFinal ? "New campaign" : mode === "challenge" ? "Continue" : mode === "ranked" ? "Next ranked match" : "Play again"}</Brass>
        ) : (
          <>
            <Brass kind="big" onClick={onRedeploy}>{mode === "ranked" ? "Rematch" : "Re-Deploy Forces"}</Brass>
            <Brass onClick={onRetreat}>{mode === "challenge" ? "Retreat to Map" : guest ? "Exit" : "Home"}</Brass>
          </>
        )}
      </div>
    </div>
  );
}

/** XP earned, the bar filling, and a promotion moment when a level is crossed. */
function CareerCard({ c }: { c: { before: number; after: number; lines: [string, number][] } }) {
  const b = careerFor(c.before);
  const a = careerFor(c.after);
  const up = a.level > b.level;
  const gain = c.after - c.before;
  const [shown, setShown] = useState({ level: b.level, pct: b.pct, snap: true });
  useEffect(() => {
    const t: number[] = [];
    const at = (ms: number, fn: () => void) => t.push(window.setTimeout(fn, ms));
    if (up) {
      at(1500, () => setShown({ level: b.level, pct: 1, snap: false }));
      at(2500, () => { setShown({ level: a.level, pct: 0, snap: true }); sound.play("stamp"); });
      at(2650, () => setShown({ level: a.level, pct: a.pct, snap: false }));
    } else at(1500, () => setShown({ level: a.level, pct: a.pct, snap: false }));
    return () => t.forEach((id) => window.clearTimeout(id));
  }, []);
  const promoted = up && shown.level === a.level;
  return (
    <aside className={`career-card${promoted ? " promoted" : ""}`} aria-label="Commander career">
      <span className="cc-kicker">Commander career</span>
      <b className="cc-gain">+{gain} XP</b>
      <ul className="cc-lines">{c.lines.map(([l, n]) => <li key={l}><span>{l}</span><b>+{n}</b></li>)}</ul>
      <span className="cc-title">Level {shown.level} · {titleFor(shown.level)}</span>
      <span className="cc-bar"><i style={{ width: `${shown.pct * 100}%`, transition: shown.snap ? "none" : undefined }} /></span>
      <span className="cc-next">{promoted ? `PROMOTED to ${a.title}` : `${a.need - a.into} XP to ${titleFor(a.level + 1)}`}</span>
    </aside>
  );
}
