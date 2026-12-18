// The three biggest clashes of the battle, played back one at a time in a sheet of its own. It opens while the
// result is still being recorded, so the player has something to watch; it never runs off the top of the screen.
import { cardImg } from "../skin.ts";
import { useEffect, useState } from "react";
import { RANK_NAME } from "../../game/ranks.ts";
import { sound } from "../../audio/sound.ts";
import { Brass } from "../components.tsx";
import type { LogLine, Rank } from "../../game/types.ts";

const WEIGHT: Record<Rank, number> = { flag: 10, marshal: 6, bomb: 5, general: 4, spy: 3, miner: 2, scout: 1 };

/** `log` is newest first; the picks are returned in the order they happened. */
export function highlights(log: LogLine[]): LogLine[] {
  const score = (l: LogLine) => WEIGHT[l.a] + WEIGHT[l.d];
  const top = [...log].sort((x, y) => score(y) - score(x)).slice(0, 3);
  return [...log].reverse().filter((l) => top.includes(l));
}

export function Replay({ log, onClose }: { log: LogLine[]; onClose: () => void }) {
  const clashes = highlights(log);
  const [n, setN] = useState(0);
  const c = clashes[n];
  const last = n === clashes.length - 1;
  useEffect(() => {
    if (!c) return;
    const t = window.setTimeout(() => sound.play("attack"), 500);
    const next = last ? 0 : window.setTimeout(() => setN(n + 1), 2600);
    return () => { window.clearTimeout(t); window.clearTimeout(next); };
  }, [n, last, c]);
  const card = (t: Rank, mine: boolean, out: boolean) => (
    <figure className={`rp-card${out ? " out" : ""}`}>
      <img src={cardImg(t)} alt="" />
      <figcaption>{mine ? "Your" : "Enemy"} {RANK_NAME[t]}</figcaption>
    </figure>
  );
  return (
    <div className="replay" role="dialog" aria-modal="true" aria-label="Battle replay" onClick={onClose}>
      <div className="rp-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rp-head">
          <span className="rp-k">Battle replay</span>
          {c ? <h3>Clash {n + 1} of {clashes.length}</h3> : <h3>No clashes to show</h3>}
          <span className="rp-dots" aria-hidden="true">{clashes.map((_, i) => <i key={i} className={i === n ? "on" : i < n ? "seen" : ""} />)}</span>
        </div>
        {c && (
          <>
            <div className="rp-pair" key={n}>
              {card(c.a, c.mine, c.r === "d" || c.r === "both")}
              {card(c.d, !c.mine, c.r === "a" || c.r === "both")}
            </div>
            <p className="rp-msg" key={`m${n}`}>{c.msg}</p>
          </>
        )}
        <div className="rp-actions">
          {c && last && <Brass onClick={() => setN(0)}>Watch again</Brass>}
          <Brass kind="big" onClick={onClose}>Close</Brass>
        </div>
      </div>
    </div>
  );
}
