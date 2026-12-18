// Collectibles: after a battle that earns one, the medal is presented on its own dark overlay — the chip art in a
// spotlight, the XP it grants, and the collection rank it feeds. The home screen keeps the latest one in a small
// display chip, and the profile lays the whole rank out as a grid. Collectibles without their chip art yet stay
// locked and show a mystery slot — no stand-in art, no plain tiles.
import { useEffect, useState } from "react";
import { Brass } from "./components.tsx";
import { ACHIEVEMENTS, ACH_XP, achievementArt, type Achievement } from "../campaign/achievements.ts";

/** The full-screen moment a collectible is earned. A click anywhere, the button, or Escape returns to the report. */
export function CollectibleMoment({ a, collection, queued = 0, onDone }: {
  a: Achievement;
  /** Everything earned so far, in earn order. */
  collection: string[];
  /** Collectibles earned here but held back for their own moment later. */
  queued?: number;
  onDone: () => void;
}) {
  const [missing, setMissing] = useState(false);
  const art = achievementArt(a);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onDone(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onDone]);
  return (
    <div className="col-moment" role="dialog" aria-modal="true" aria-label={`Collectible earned: ${a.name}. ${a.line}`} onClick={onDone}>
      <div className="col-frame" onClick={(e) => e.stopPropagation()}>
        <span className="col-kicker">Collectible earned</span>
        <div className="col-stage" aria-hidden="true">
          <span className="col-rays" />
          <span className="col-halo" />
          {!missing && <span className="col-art"><img src={art} alt="" draggable={false} onError={() => setMissing(true)} /></span>}
        </div>
        <h3 className="col-name">{a.name}</h3>
        <p className="col-line">{a.line}</p>
        <p className="col-gain"><img src="/assets/ui/xp.webp" alt="" />+{ACH_XP} XP</p>
        <p className="col-rank">Collection rank <b>{collection.length} / {ACHIEVEMENTS.length}</b></p>
        {queued > 0 && <p className="col-queued">+{queued} more {queued === 1 ? "earns" : "earn"} their moment after your next {queued === 1 ? "battle" : "battles"}</p>}
        <Brass kind="big" onClick={onDone}>Continue</Brass>
      </div>
    </div>
  );
}

/** The latest collectible on the home screen: the art, the name, and where the collection stands. */
export function CollectibleChip({ a, collected }: { a: Achievement; collected: number }) {
  const [missing, setMissing] = useState(false);
  const art = achievementArt(a);
  return (
    <span className="cc-chip">
      <span className="cc-chip-art">{!missing && <img src={art} alt="" draggable={false} onError={() => setMissing(true)} />}</span>
      <span className="cc-chip-copy">
        <b className="cc-chip-name">{a.name}</b>
        <span className="cc-chip-sub">{collected} / {ACHIEVEMENTS.length} collected · +{ACH_XP} XP</span>
      </span>
    </span>
  );
}

/** A collectible on the profile rank grid: the art, the name, and how it is earned. Locked ones show a mystery slot. */
export function AchievementTile({ a, earned }: { a: Achievement; earned: boolean }) {
  const [missing, setMissing] = useState(false);
  const art = achievementArt(a);
  return (
    <li className={`ach-tile${earned ? " earned" : " locked"}${missing ? " no-art" : ""}`} title={earned ? a.line : a.how}>
      <span className="ach-tile-art">
        {!missing ? <img src={art} alt="" loading="lazy" draggable={false} onError={() => setMissing(true)} /> : <b aria-hidden="true">?</b>}
      </span>
      <b className="ach-tile-name">{a.name}</b>
      <span className="ach-tile-how">{earned ? a.line : a.how}</span>
      <span className="ach-tile-state">{earned ? `Unlocked · +${ACH_XP} XP` : "Locked"}</span>
    </li>
  );
}
