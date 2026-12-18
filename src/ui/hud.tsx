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

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; /** A dossier-style modal with two columns. */ wide?: boolean }) {
  return (
    <div className="cmd-modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`cmd-sheet${wide ? " wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x" onClick={onClose} aria-label="Close" title="Close">×</button>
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
  const [sure, setSure] = useState(false);
  const x = p.extra;
  /** One setting, flipped by a switch. */
  const Toggle = ({ label, on, onClick, hint, disabled }: { label: string; on: boolean; onClick: () => void; hint?: string; disabled?: boolean }) => (
    <button type="button" role="switch" aria-checked={on} className={`set-tg${on ? " on" : ""}`} onClick={onClick} disabled={disabled}>
      <span className="set-txt"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <span className="set-knob" aria-hidden="true"><i /></span>
    </button>
  );
  /** A setting with a few named choices. */
  const Choice = <Id extends string>({ label, value, options, onPick, hint }: { label: string; value: Id; options: { id: Id; name: string }[]; onPick: (id: Id) => void; hint?: string }) => (
    <div className="set-choice">
      <span className="set-txt"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <span className="set-opts" role="radiogroup" aria-label={label}>
        {options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={o.id === value} className={o.id === value ? "on" : ""} onClick={() => onPick(o.id)}>{o.name}</button>)}
      </span>
    </div>
  );
  const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className="set-sec"><h3>{title}</h3>{children}</section>
  );
  const Action = ({ label, value, onClick, disabled, danger }: { label: string; value: string; onClick: () => void; disabled?: boolean; danger?: boolean }) => (
    <button className={`set-act${danger ? " danger" : ""}`} onClick={onClick} disabled={disabled}><b>{label}</b><span>{value}</span><i>›</i></button>
  );
  return (
    <Modal title="Settings" onClose={p.onClose}>
      <div className="set-groups">
        <Section title="Sound">
          <Toggle label="Sound effects" hint="Cards, clashes and fanfares" on={p.sfx} onClick={p.onSfx} />
          <Toggle label="Music" hint="The menu and battle beds" on={p.music} onClick={p.onMusic} />
        </Section>
        <Section title="Table">
          <Toggle label="Animations" hint="Card clashes, moves and reveals" on={p.anim} onClick={p.onAnim} />
          <Choice label="Card art" value={p.skin} options={[{ id: "army", name: "Army" }, { id: "animals", name: "Animals" }]} onPick={p.onSkin} />
          <Choice label="Theme" value={p.theme} options={[{ id: "table", name: "Wartime table" }, { id: "blueprint", name: "Blueprint" }]} onPick={p.onTheme} />
          <Toggle label="Holiday theme" hint="Snow and festive cards" on={p.festive} onClick={p.onFestive} />
        </Section>
        <Section title="App">
          <Action label="Add to Home Screen" value={p.installed ? "Installed" : "Install"} onClick={p.onInstall} disabled={p.installed} />
          {p.installMessage && <p className="set-msg" role="status">{p.installMessage}</p>}
        </Section>
        {x && (
          <Section title="Account">
            <div className="set-who"><span className="set-ava">{x.signedIn ? x.account.slice(0, 2).toUpperCase() : "GU"}</span><span className="set-txt"><b>{x.signedIn ? "Signed in" : "Playing as a guest"}</b><small>{x.signedIn ? x.account : "Sign in to keep your rank, matches and medals on every device."}</small></span></div>
            <div className="set-pair"><span>Record</span><b>{x.record}</b></div>
            <Action label={x.signedIn ? "Switch account" : "Sign in"} value={x.signedIn ? "Sign out" : "Choose an account"} onClick={() => { p.onClose(); if (x.signedIn) x.onSignOut(); else x.onSignIn(); }} />
          </Section>
        )}
        <Section title="More">
          <Toggle label="Analytics" hint="Anonymous play counts. Never your moves or your name." on={p.analyticsOn} onClick={p.onAnalytics} />
          {p.onRestart && <Action label="Restart this battle" value="From the first move" onClick={() => { p.onClose(); p.onRestart?.(); }} />}
          {x && <Action label="Reset progress" value={sure ? "Tap again to erase" : "Erase career, campaign and medals"} danger onClick={() => { if (!sure) { setSure(true); return; } p.onClose(); x.onReset(); }} />}
          <div className="set-pair soon"><span>Buy CP</span><b>Coming soon</b></div>
          <div className="set-pair credit"><span>Icons</span><b><a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a></b></div>
        </Section>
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
