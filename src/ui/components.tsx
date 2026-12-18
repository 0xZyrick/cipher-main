declare const __JAM__: boolean;
const JAM = typeof __JAM__ !== "undefined" && __JAM__;
import { cardImg } from "./skin.ts";
// Shared UI atoms: 9-slice brass buttons, metal plates, paper sheets, cards.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { Piece } from "../game/types.ts";

export { cardImg };
export const terrainImg = (m: string) => `/assets/terrain_${m}.webp`;

export function Brass({ children, onClick, disabled, kind, title }: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  kind?: "" | "alt" | "big" | "order";
  title?: string;
}) {
  return (
    <button className={`brass ${kind ?? ""}`.trim()} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function Plate({ on, children }: { on?: boolean; children: ReactNode }) {
  return <div className={`plate${on ? " on" : ""}`}>{children}</div>;
}

export function Sheet({ children, style, className, id, role }: { children: ReactNode; style?: CSSProperties; className?: string; id?: string; role?: string }) {
  return (
    <div id={id} className={`sheet${className ? " " + className : ""}`} style={style} role={role}>
      {children}
    </div>
  );
}

/** One spark of the victory burst: the angle it flies at, when it starts and how far it goes. */
type Flare = CSSProperties & { "--a": string; "--delay": string; "--d": string };
const FLARES: Flare[] = Array.from({ length: 12 }, (_, i) => ({ "--a": `${i * 30}deg`, "--delay": `${(i % 4) * 0.1}s`, "--d": `${120 + (i % 3) * 46}px` }));
/** The victory or defeat banner art, with the light that sweeps across it. */
export function BannerArt({ win }: { win: boolean }) {
  const file = `/assets/ui/${win ? "victory" : "failure"}.webp`;
  return (
    <span className={`sheen rp-art${win ? "" : " dim"}`} style={{ "--art": `url(${file})` } as CSSProperties}>
      <img src={file} alt="" draggable={false} />
    </span>
  );
}

/** The sparks that fly out from behind the crown on a victory banner. */
export function Flares() {
  return (
    <span className="rp-flares" aria-hidden="true">
      {FLARES.map((f, i) => <i key={i} style={f} />)}
      <b className="rp-burst" />
      <b className="rp-embers" />
    </span>
  );
}

export function LoadingStatus({ label }: { label: string }) {
  return (
    <div className="loading-status" role="status" aria-live="polite" aria-busy="true">
      <span className="loading-spinner" aria-hidden="true" />
      <span className="loading-label">{label}</span>
      <span className="loading-track" aria-hidden="true"><i /></span>
    </div>
  );
}

/** One board tile (card). show = the real face is visible. */
export function CardFace({ p, show, className, dataK, dataDir, onClick, ariaLabel, style }: {
  p: Piece | null;
  show: boolean;
  className?: string;
  dataK?: string;
  dataDir?: string;
  onClick?: () => void;
  ariaLabel: string;
  style?: CSSProperties;
}) {
  return (
    <button
      className={className}
      onClick={onClick}
      aria-label={ariaLabel}
      style={{
        ...style,
        backgroundImage: p ? `url(${cardImg(show ? p.t : "back")})` : undefined,
      }}
      data-k={dataK}
      data-dir={dataDir}
    />
  );
}

export function Chip({ k, label }: { k: number; label: string }) {
  return (
    <span className="roster-chip" title={label}>
      {label} {k > 0 && <b>{"▲".repeat(Math.min(k, 3))}</b>}
    </span>
  );
}

const SPREAD = ["spy", "scout", "miner", "general", "marshal", "bomb", "flag"];

/** Home: a hand fanned on an arc round a point off the left edge, reaching toward the top, the bottom and the side.
 *  The card nearest the finger or pointer slides out and straightens. */
export function CardSpread() {
  const [on, setOn] = useState<number | null>(null);
  const pick = (e: RPointerEvent<HTMLDivElement>) => {
    let best = 0, bd = Infinity;
    Array.from(e.currentTarget.children).forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.x + r.width / 2), e.clientY - (r.y + r.height / 2));
      if (d < bd) { bd = d; best = i; }
    });
    setOn(best);
  };
  const mid = (SPREAD.length - 1) / 2;
  return (
    <div className="spread" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setOn(null)} aria-hidden="true">
      {SPREAD.map((t, i) => {
        const a = ((i - mid) * 19 * Math.PI) / 180; // 19 degrees between cards
        return (
          <i
            key={t}
            className={`sc${on === i ? " on" : ""}`}
            style={{ ["--ax" as string]: Math.cos(a).toFixed(3), ["--ay" as string]: Math.sin(a).toFixed(3), ["--r" as string]: `${(-(i - mid) * 7).toFixed(1)}deg`, backgroundImage: `url(${cardImg(t)})` }}
          />
        );
      })}
    </div>
  );
}

/** Home header: a hand of cards fanned on an arc. The card nearest the finger or pointer lifts and straightens. */
export function CardFan() {
  const [on, setOn] = useState<number | null>(null);
  const pick = (e: RPointerEvent<HTMLDivElement>) => {
    let best = 0, bd = Infinity;
    Array.from(e.currentTarget.children).forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.x + r.width / 2));
      if (d < bd) { bd = d; best = i; }
    });
    setOn(best);
  };
  const mid = (SPREAD.length - 1) / 2;
  return (
    <div className="fan" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setOn(null)} role="img" aria-label="Cipher">
      {SPREAD.map((t, i) => (
        <i key={t} className={`fc${on === i ? " on" : ""}`} style={{ ["--o" as string]: i - mid, backgroundImage: `url(${cardImg(t)})` }} />
      ))}
    </div>
  );
}

/** One full-bleed table scene (Login, Home, Leaderboard): the wood table, nothing on it. */
export function TableScene({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={`screen scene${className ? " " + className : ""}`}>
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      <div className="scene-body">{children}</div>
    </div>
  );
}

const BOOM_FRAMES = 15;
/**
 * Explosion sprite played exactly once, centred on its parent card (the parent must be position: relative).
 * Calls onDone after the last frame, so the caller can wait for the real end of the animation.
 */
export function Boom({ onDone, frameMs = 85, size = 2, delay = 0 }: { onDone: () => void; frameMs?: number; size?: number; delay?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let raf = 0;
    let dead = false;
    const node = el.current;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      if (dead || !node) return;
      const f = Math.floor((now - start) / frameMs);
      if (f < 0) {
        raf = requestAnimationFrame(tick);
        return;
      }
      if (f >= BOOM_FRAMES) {
        node.style.opacity = "0";
        done.current();
        return;
      }
      node.style.opacity = "1";
      node.style.backgroundPosition = `${(f % 5) * 25}% ${Math.floor(f / 5) * 50}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, [frameMs, delay]);
  return <span ref={el} className="boom-fx" style={{ ["--s" as string]: size }} aria-hidden="true" />;
}

/** Small branding line, sits low on any dark background. */
export function PoweredBy({ className }: { className?: string }) {
  if (JAM) return null;
  return (
    <div className={`powered${className ? " " + className : ""}`}>
      <span>Powered by</span>
      <b>Starknet</b>
    </div>
  );
}
