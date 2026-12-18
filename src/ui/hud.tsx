// Command HUD pieces shared by the home and battle screens: icon buttons, modals, profile tags, player badge.
import { useState, type ReactNode } from "react";
import { Brass } from "./components.tsx";
import { Insignia } from "./insignia.tsx";
import { rankProgress } from "../rating/elo.ts";
import type { Theme } from "./theme.ts";

import { GI, type GiName } from "./gi.ts";

/** Game-icons.net artwork (CC BY 3.0, see CREDITS.md), drawn in the current text colour. */
export function GameIcon({ name, size = 28, className }: { name: GiName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">
      {GI[name].map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

type HudIcon = "gear" | "exit" | "flag" | "trophy" | "chevron";
const HUD_GI: Record<Exclude<HudIcon, "chevron">, GiName> = { gear: "gear", exit: "exit", flag: "surrender", trophy: "trophy" };
export function Icon({ d, size = 28 }: { d: HudIcon; size?: number }) {
  if (d === "chevron") {
    return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  return <GameIcon name={HUD_GI[d]} size={size} />;
}

export function IconBtn({ label, icon, onClick, danger, disabled }: { label: string; icon: HudIcon; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button className={`hud-btn${danger ? " danger" : ""}`} title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      <Icon d={icon} />
    </button>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="cmd-modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="cmd-sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function ConfirmModal({ title, body, confirm, cancel = "Stay", onConfirm, onCancel, onDismiss }: { onDismiss?: () => void; title: string; body: ReactNode; confirm: string; cancel?: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal title={title} onClose={onDismiss ?? onCancel}>
      <p>{body}</p>
      <div className="cmd-actions">
        <Brass kind="alt" onClick={onCancel}>{cancel}</Brass>
        <Brass kind="alt" onClick={onConfirm}>{confirm}</Brass>
      </div>
    </Modal>
  );
}

export interface SettingsExtra {
  account: string;
  record: string;
  signedIn: boolean;
  onSignOut: () => void;
  onSignIn: () => void;
  onReset: () => void;
}
export interface SettingsProps {
  sfx: boolean; music: boolean; anim: boolean; theme: Theme; analyticsOn: boolean;
  onSfx: () => void; onMusic: () => void; onAnim: () => void; onTheme: () => void; onAnalytics: () => void;
  skin: "army" | "animals"; festive: boolean; onSkin: () => void; onFestive: () => void;
  onInstall: () => void; installMessage: string | null; installed: boolean;
  onRestart?: () => void; onClose: () => void;
  /** Home only: account, record, sign out and reset. */
  extra?: SettingsExtra;
}
export function SettingsModal(p: SettingsProps) {
  const [more, setMore] = useState(false);
  const [sure, setSure] = useState(false);
  const Row = ({ label, on, onClick, danger, disabled }: { label: string; on: string; onClick: () => void; danger?: boolean; disabled?: boolean }) => (
    <button className={`set-row${danger ? " danger" : ""}`} onClick={onClick} disabled={disabled}><span>{label}</span><b>{on}</b></button>
  );
  const x = p.extra;
  return (
    <Modal title="Settings" onClose={p.onClose}>
      <div className="set-list">
        <Row label="Sound effects" on={p.sfx ? "On" : "Off"} onClick={p.onSfx} />
        <Row label="Music" on={p.music ? "On" : "Off"} onClick={p.onMusic} />
        <Row label="Animations" on={p.anim ? "On" : "Off"} onClick={p.onAnim} />
        <Row label="Add to Home Screen" on={p.installed ? "Installed" : "Add"} onClick={p.onInstall} disabled={p.installed} />
        {p.installMessage && <div className="set-row static" role="status"><span>{p.installMessage}</span></div>}
        {p.onRestart && <Row label="Restart this battle" on="Restart" onClick={p.onRestart} />}
        {x && (x.signedIn
          ? <Row label={x.account} on="Sign out" onClick={() => { p.onClose(); x.onSignOut(); }} />
          : <Row label="Guest" on="Sign in" onClick={() => { p.onClose(); x.onSignIn(); }} />)}
        <Row label="Cards" on={p.skin === "army" ? "Army" : "Animals"} onClick={p.onSkin} />
        <Row label="Christmas" on={p.festive ? "On" : "Off"} onClick={p.onFestive} />
        <button className="set-row more" onClick={() => setMore((m) => !m)} aria-expanded={more}><span>More…</span><b>{more ? "−" : "+"}</b></button>
        {more && (
          <>
            <Row label="Theme" on={p.theme === "table" ? "Wartime table" : "Blueprint"} onClick={p.onTheme} />
            <Row label="Analytics" on={p.analyticsOn ? "On" : "Off"} onClick={p.onAnalytics} />
            {x && <div className="set-row static"><span>Record</span><b>{x.record}</b></div>}
            {x && <Row label="Progress" on={sure ? "Tap again to reset" : "Reset"} danger onClick={() => { if (!sure) { setSure(true); return; } p.onClose(); x.onReset(); }} />}
            <div className="set-row soon"><span>Buy CP</span><b>Soon</b></div>
            <div className="set-row static"><span>Icons</span><b><a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a></b></div>
          </>
        )}
      </div>
      <div className="cmd-actions"><Brass kind="alt" onClick={p.onClose}>Close</Brass></div>
    </Modal>
  );
}

/** The four portraits. A match gives each side a different one. */
export const PORTRAITS = ["garrison", "fortress", "blitz", "shadow"] as const;
export function portraitFor(name: string, taken: string): string {
  void name; void taken;
  return "/assets/army/player.webp";
}

/** Battle side-rail profile: the name sits above the portrait in a disabled plate (never clickable). Grey when it is not their move. */
export function ProfileTag({ name, art, active, cp, tone }: { name: string; art: string; active: boolean; cp?: number; tone: "foe" | "me" }) {
  return (
    <div className={`ptag ${tone}${active ? " active" : ""}`}>
      <button type="button" className="ptag-name" disabled tabIndex={-1}>{name}</button>
      <div className="ptag-art" style={{ backgroundImage: `url(${art})` }}>
        {cp !== undefined && <em title="Command points">{cp}<small>CP</small></em>}
      </div>
    </div>
  );
}

/** Home, top left: your portrait from the match table, name, insignia, points and the bar to the next rank. Opens the command profile. */
export function ProfileCard({ name, portrait, rating, career, onClick }: { name: string; portrait: string; rating: number | null; career?: { level: number; title: string; pct: number }; onClick: () => void }) {
  const p = rankProgress(rating ?? 0);
  return (
    <button className="pcard" onClick={onClick} title="Profile">
      <span className="pcard-art" style={{ backgroundImage: `url(${portrait})` }} />
      <span className="pcard-text">
        <b className="pcard-name">{name}</b>
        <span className="pcard-rank"><Insignia rank={p.rank.id} size={26} /><b>{rating === null ? "—" : rating.toLocaleString("en-US")}</b></span>
        <span className="hb-bar"><i style={{ width: `${rating === null ? 0 : Math.round(p.fraction * 100)}%` }} /></span>
        {career && <span className="pcard-career"><b>LV {career.level}</b><em>{career.title}</em><span className="hb-bar xp"><i style={{ width: `${Math.round(career.pct * 100)}%` }} /></span></span>}
      </span>
    </button>
  );
}

/** Brass corner plates and rivets on the board itself. */
export function BrassCorners() {
  return (
    <>
      {["tl", "tr", "bl", "br"].map((c) => (
        <span key={c} className={`bcorner ${c}`} aria-hidden="true"><i /><i /><i /></span>
      ))}
    </>
  );
}
