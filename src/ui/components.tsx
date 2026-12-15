// Shared UI atoms: 9-slice brass buttons, metal plates, paper sheets, cards.
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from "react";
import type { Piece } from "../game/types.ts";

export const cardImg = (t: string) => `/assets/card_${t}.webp`;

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

export function Sheet({ children, style, className, id }: { children: ReactNode; style?: CSSProperties; className?: string; id?: string }) {
  return (
    <div id={id} className={`sheet${className ? " " + className : ""}`} style={style}>
      {children}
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

const FAN = ["scout", "general", "miner", "marshal", "spy", "bomb", "flag"];

/** A hand of cards that fans out and leans toward the pointer (mouse or touch). */
export function CardFan() {
  const set = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", String(((e.clientX - r.left) / r.width) * 2 - 1));
    e.currentTarget.style.setProperty("--my", String(((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const reset = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty("--mx", "0");
    e.currentTarget.style.setProperty("--my", "0");
  };
  return (
    <div className="fan" onPointerMove={set} onPointerLeave={reset} onPointerUp={reset} aria-hidden="true">
      {FAN.map((t, i) => (
        <i key={t} style={{ ["--i" as string]: i - 3, backgroundImage: `url(${cardImg(t)})` }} />
      ))}
    </div>
  );
}
