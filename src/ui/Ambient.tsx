// Ambient life for the menu scenes: drifting embers, slow smoke and a breathing sunset glow, all CSS and
// pointer-transparent. `local` pins it inside a positioned parent (the login hero) instead of the whole window.
import { useMemo } from "react";

const rand = (seed: number) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

export function Ambient({ local, embers = 26 }: { local?: boolean; embers?: number }) {
  const sparks = useMemo(() => Array.from({ length: embers }, (_, i) => ({
    left: `${(rand(i + 1) * 100).toFixed(1)}%`,
    size: 2 + rand(i + 40) * 3.5,
    dur: 9 + rand(i + 80) * 11,
    delay: -rand(i + 120) * 20,
    drift: (rand(i + 160) - 0.5) * 140,
    peak: 0.45 + rand(i + 200) * 0.5,
  })), [embers]);
  return (
    <div className={`amb${local ? " local" : ""}`} aria-hidden="true">
      <i className="amb-glow" />
      <i className="amb-smoke a" />
      <i className="amb-smoke b" />
      {sparks.map((s, i) => (
        <b key={i} className="amb-ember" style={{ left: s.left, width: s.size, height: s.size, animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s`, ["--dx" as string]: `${s.drift}px`, ["--pk" as string]: s.peak }} />
      ))}
    </div>
  );
}
