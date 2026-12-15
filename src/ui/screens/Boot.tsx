// Boot: black screen, studio mark centred, loader and the continue prompt low on the screen.
import { useEffect, useState } from "react";

export function Boot({ onDone }: { onDone: () => void }) {
  const [pct, setPct] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let v = 0;
    const t = setInterval(() => {
      v = Math.min(100, v + 7 + Math.random() * 12);
      setPct(Math.floor(v));
      if (v >= 100) {
        clearInterval(t);
        setReady(true);
      }
    }, 110);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="screen" id="boot-screen" onClick={ready ? onDone : undefined} role="button" aria-label="Click to continue">
      <div className="mark">ZYRICK STUDIO</div>
      <div className="boot-low">
        <div className="bar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="prompt">{ready ? "Click to continue" : `Loading ${pct}%`}</div>
      </div>
    </div>
  );
}
