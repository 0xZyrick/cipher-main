// Debrief: the victory banner and the defeat banner the moment the battle ends, then the report once Starknet
// has confirmed the result. Stars: primary objective, "No Officers Lost" (D: officers survived), "Under 15 Turns" (D4).
import { Replay } from "./Replay.tsx";
import type { LogLine } from "../../game/types.ts";
import { useEffect, useState } from "react";
import { battleOutcome } from "../../game/engine.ts";
import { sound } from "../../audio/sound.ts";
import type { BattleState } from "../../game/types.ts";
import { BannerArt, Brass, Flares } from "../components.tsx";
import { careerFor, titleFor } from "../../campaign/career.ts";
import { AchievementCard } from "../AchievementCard.tsx";
import type { Achievement } from "../../campaign/achievements.ts";

/** Starknet recording the result while it is already on screen. */
export type ChainState = "none" | "saving" | "done" | "failed";
export interface Chain { state: ChainState; /** Why a recording failed, in plain words. */ note: string | null }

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
  /** Link to the Starknet transaction that recorded the result. */
  txUrl?: string;
  /** Ranked only: filled in once the rating is settled. */
  rating?: { before: number; after: number; delta: number; opponent: string; promoted: string | null };
  /** The medal this battle earned, shown in its own moment after the banner. */
  achievement?: Achievement;
  /** Medals earned but still waiting for their moment. */
  queued?: number;
  /** Which world's artwork the medals use. */
  skin?: "army" | "animals";
}

export function computeStars(state: BattleState): { stars: number; officersLost: boolean } {
  const out = battleOutcome(state);
  let stars = out.victory ? 1 : 0;
  if (out.victory && !out.officersLost) stars += 1;
  if (out.victory && out.turns < 15) stars += 1;
  return { stars, officersLost: out.officersLost };
}

export function Debrief({ data, mode, isFinal, chain, onRetry, onContinue, onRedeploy, onRetreat, guest, onSignIn }: {
  guest?: boolean;
  onSignIn?: () => void;
  data: DebriefData;
  mode: "normal" | "challenge" | "ranked";
  isFinal?: boolean;
  chain: Chain;
  onRetry: () => void;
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
  const hasLog = !!data.log?.length;
  const saving = chain.state === "saving";

  useEffect(() => { sound.play("stamp"); }, []);
  // one burst of sound with the flares, then quiet
  useEffect(() => {
    if (!data.victory) return;
    const t = window.setTimeout(() => sound.play("swoosh"), 420);
    return () => window.clearTimeout(t);
  }, [data.victory]);

  const [replay, setReplay] = useState(false);
  const [report, setReport] = useState(false);
  const [medal, setMedal] = useState(false);
  const [impatient, setImpatient] = useState(false);

  // the medal lands a beat after the banner, with its own sound: its own moment
  useEffect(() => {
    if (!data.achievement) return;
    const t = window.setTimeout(() => { setMedal(true); sound.play("unlock"); }, 1700);
    return () => window.clearTimeout(t);
  }, [data.achievement]);
  // a slow confirmation should not hold the player hostage
  useEffect(() => {
    if (!saving) { setImpatient(false); return; }
    const t = window.setTimeout(() => setImpatient(true), 30_000);
    return () => window.clearTimeout(t);
  }, [saving]);

  /** The report opens once the result is confirmed, or when waiting is given up. */
  const openReport = () => { if (!saving || impatient) setReport(true); };

  return (
    <div id="debrief-screen">
      {replay && data.log && <Replay log={data.log} onClose={() => setReplay(false)} />}
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      {!report && (
        <div className={`result-pop ${data.victory ? "win" : "lose"}`}>
          <div className={`rp-banner ${data.victory ? "win" : "lose"}`}>
            <BannerArt win={data.victory} />
            <h1>{data.victory ? "Victory" : "Defeat"}</h1>
            {data.victory && <Flares />}
          </div>
          <p className="rp-reason">{data.reason}</p>
          <div className="rp-actions">
            <Brass kind="big" disabled={saving && !impatient} onClick={openReport} aria-busy={saving && !impatient}>
              {saving && !impatient ? "Recording result…" : "See battle report"}
            </Brass>
            {hasLog && <Brass onClick={() => setReplay(true)}>Watch replay</Brass>}
          </div>
          {saving && !impatient && <p className="rp-chain" role="status">Recording your result on Starknet. The report opens the moment it confirms.</p>}
          {saving && impatient && <button className="text-btn rp-skip" onClick={openReport}>Don't wait for the record</button>}
          {chain.state === "failed" && (
            <div className="rp-chain failed" role="alert">
              <b>The result is not recorded yet.</b>
              <span>{chain.note}</span>
              <div className="rp-actions">
                <Brass onClick={onRetry}>Try again</Brass>
                <Brass kind="alt" onClick={() => setReport(true)}>See the report anyway</Brass>
              </div>
            </div>
          )}
          {data.achievement && medal && <AchievementCard a={data.achievement} skin={data.skin ?? "army"} queued={data.queued ?? 0} />}
        </div>
      )}
      {report && <div className="report-card">
        <div className="copy">
          <div className={`headline ${data.victory ? "win" : ""}`}>{headline}</div>
          <div className="stat-lines">{sub}</div>
          {mode === "ranked" && (
            <div className={`rating-line${data.rating ? (data.rating.delta >= 0 ? " up" : " down") : ""}`}>
              {data.rating
                ? <><img className="coin" src="/assets/ui/rp.webp" alt="" />Rating {data.rating.before.toLocaleString("en-US")} → <b>{data.rating.after.toLocaleString("en-US")}</b> ({data.rating.delta >= 0 ? "+" : ""}{data.rating.delta}) vs {data.rating.opponent}</>
                : chain.state === "saving" ? "Recording rating…" : "Rating not updated yet"}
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
          {data.achievement && (
            <div className="ach-line">
              <b>Achievement unlocked: {data.achievement.name}</b>
              <span>{data.achievement.line}{data.queued ? ` · ${data.queued} more waiting on your profile` : ""}</span>
            </div>
          )}
          {!data.victory && mode === "challenge" && (
            <div className="intel"><b>Intel:</b> {data.intelNote}</div>
          )}
        </div>
        <div className="star-row" aria-label={`${stars} of 3 stars`}>
          {[0, 1, 2].map((i) => (
            <img key={i} className={i < stars ? "star" : "star off"} style={{ animationDelay: `${1.15 + i * 0.22}s` }} src="/assets/star_gold.webp" alt={i < stars ? "star earned" : "no star"} />
          ))}
        </div>
      </div>}
      {data.txUrl && <a className="tx-link" href={data.txUrl} target="_blank" rel="noreferrer">View on Starknet</a>}
      {report && data.career && <CareerCard c={data.career} />}
      {report && data.victory && data.next && <div className="next-pill"><span>Next step</span>{data.next}</div>}
      {report && data.unlocked?.map((r) => <div className="unlock" key={r.name}><b>Unlocked: {r.name}</b><span>{r.text} Active from your next battle, except ranked.</span></div>)}
      {report && guest && onSignIn && (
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
      {report && (
        <div className="debrief-actions">
          {hasLog && <Brass onClick={() => setReplay(true)}>Watch replay</Brass>}
          {data.victory ? (
            <Brass kind="big" onClick={onContinue}>{isFinal ? "New campaign" : mode === "challenge" ? "Continue" : mode === "ranked" ? "Next ranked match" : "Play again"}</Brass>
          ) : (
            <>
              <Brass kind="big" onClick={onRedeploy}>{mode === "ranked" ? "Rematch" : "Re-Deploy Forces"}</Brass>
              <Brass onClick={onRetreat}>{mode === "challenge" ? "Retreat to Map" : guest ? "Exit" : "Home"}</Brass>
            </>
          )}
        </div>
      )}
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
      <b className="cc-gain"><img className="coin" src="/assets/ui/xp.webp" alt="" />+{gain} XP</b>
      <ul className="cc-lines">{c.lines.map(([l, n]) => <li key={l}><span>{l}</span><b>+{n}</b></li>)}</ul>
      <span className="cc-title">Level {shown.level} · {titleFor(shown.level)}</span>
      <span className="cc-bar"><i style={{ width: `${shown.pct * 100}%`, transition: shown.snap ? "none" : undefined }} /></span>
      <span className="cc-next">{promoted ? `PROMOTED to ${a.title}` : `${a.need - a.into} XP to ${titleFor(a.level + 1)}`}</span>
    </aside>
  );
}
