// Boot: both studio marks on one dark screen, with a real loading bar.
// The bar is driven by actual start-up work: the two marks decoding, the game services being woken,
// and every image the next screens need. It fills as each job finishes; nothing is faked.
import { useEffect, useRef, useState } from "react";
import { ready, SCENE_ASSETS } from "../preload.ts";
import { PoweredBy } from "../components.tsx";
import { pingServices } from "../../chain/config.ts";

const MARKS = ["/assets/logo_zyrick.webp", "/assets/logo_wippo.webp"];

export function Boot({ onDone }: { onDone: () => void }) {
  const [pct, setPct] = useState(0);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const target = useRef(0);

  useEffect(() => {
    let dead = false;
    const jobs: Promise<unknown>[] = [
      ...MARKS.map((m) => ready(m)),
      pingServices(),
      ...SCENE_ASSETS.map((a) => ready(a)),
    ];
    let doneN = 0;
    // the marks come first so they can fade in as soon as they are decoded
    void Promise.all(MARKS.map((m) => ready(m))).then(() => !dead && setShown(true));
    jobs.forEach((j) => void j.finally(() => { doneN += 1; target.current = doneN / jobs.length; }));

    let raf = 0;
    let shownPct = 0;
    const tick = () => {
      if (dead) return;
      const goal = target.current;
      shownPct += (goal - shownPct) * 0.18 + (goal > shownPct ? 0.002 : 0);
      shownPct = Math.min(shownPct, goal);
      setPct(Math.round(shownPct * 100));
      if (target.current >= 1 && shownPct > 0.995) {
        setPct(100);
        setLeaving(true);
        setTimeout(() => !dead && onDone(), 550);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, [onDone]);

  return (
    <div className={`screen boot2${shown ? " on" : ""}${leaving ? " leaving" : ""}`} id="boot-screen" role="progressbar" aria-label="Loading" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="boot-marks">
        <img className="boot-mark zy" src={MARKS[0]} alt="Zyrick Studio" decoding="sync" draggable={false} />
        <img className="boot-mark wp" src={MARKS[1]} alt="Wippo" decoding="sync" draggable={false} />
      </div>
      <div className="boot-load" aria-hidden="true"><span>Loading the battlefield…</span><div className="boot-bar"><i style={{ width: `${pct}%` }} /></div><b>{pct}%</b></div>
      <PoweredBy className="boot-powered" />
    </div>
  );
}
