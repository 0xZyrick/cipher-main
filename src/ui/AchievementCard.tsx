// The achievement medal, drawn after the reference card: a dark green plate, a pill naming the milestone, the
// medal art, the gold title and its line, an UNLOCKED badge, and a footer saying where it lives. The animal world
// gets its own matching artwork. Until an artwork file exists, a medal is drawn in place so the card is never empty.
import { useState, type CSSProperties } from "react";
import { achievementArt, type Achievement } from "../campaign/achievements.ts";

export function AchievementCard({ a, skin, queued = 0, small = false }: { a: Achievement; skin: "army" | "animals"; /** More earned at once, waiting to be shown after later battles. */ queued?: number; small?: boolean }) {
  const [missing, setMissing] = useState(false);
  const art = achievementArt(a, skin);
  return (
    <article className={`ach-card${small ? " small" : ""}${missing ? " no-art" : ""}`} aria-label={`Achievement unlocked: ${a.name}. ${a.line}`}>
      <div className="ach-top">
        <span className="ach-pill">{a.kicker}</span>
        <span className="ach-seal" aria-hidden="true">✓</span>
      </div>
      <div className="ach-art">
        {!missing && <span className="sheen ach-pic" style={{ "--art": `url(${art})` } as CSSProperties}><img src={art} alt="" draggable={false} onError={() => setMissing(true)} /></span>}
        {missing && <span className="ach-medal" aria-hidden="true"><i /><b>★</b></span>}
      </div>
      <h3 className="ach-name">{a.name}</h3>
      <p className="ach-line">{a.line}</p>
      <span className="ach-badge">Unlocked</span>
      {!small && <footer className="ach-foot"><span>Profile achievement</span><b>Permanent</b></footer>}
      {queued > 0 && <p className="ach-queued">+{queued} more {queued === 1 ? "earns" : "earn"} their moment after your next {queued === 1 ? "battle" : "battles"}</p>}
    </article>
  );
}

/** A medal on the profile grid: the art, the name, and how it is earned. Locked ones are dimmed with the task. */
export function AchievementTile({ a, earned, skin }: { a: Achievement; earned: boolean; skin: "army" | "animals" }) {
  const [missing, setMissing] = useState(false);
  const art = achievementArt(a, skin);
  return (
    <li className={`ach-tile${earned ? " earned" : " locked"}${missing ? " no-art" : ""}`} title={earned ? a.line : a.how}>
      <span className="ach-tile-art">
        {missing ? <span className="ach-medal" aria-hidden="true"><i /><b>★</b></span> : <img src={art} alt="" loading="lazy" draggable={false} onError={() => setMissing(true)} />}
      </span>
      <b className="ach-tile-name">{a.name}</b>
      <span className="ach-tile-how">{earned ? a.line : a.how}</span>
      <span className="ach-tile-state">{earned ? "Unlocked" : "Locked"}</span>
    </li>
  );
}
