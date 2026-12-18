declare const __JAM__: boolean;
const JAM = typeof __JAM__ !== "undefined" && __JAM__;
// Login: art hero on the left (emblem, wordmark, tips), sign-in panel on the right. Guests go straight to deploy;
// sign-in opens the home screen. Both halves sit on the war-room art, never a flat colour.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TableScene } from "../components.tsx";
import { Ambient } from "../Ambient.tsx";
import { useSession, type LoginMethod } from "../../chain/session.tsx";

const G = (
  <svg viewBox="0 0 48 48" width="26" height="26" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.500 14.500 0 0 1 0-9.400l-7.900-6.100a24 24 0 0 0 0 21.600l7.900-6.100z" />
    <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.500-5.800c-2.100 1.400-4.800 2.300-8.400 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z" />
  </svg>
);
const MAIL = (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <rect x="2.500" y="5" width="19" height="14" rx="2" /><path d="M3 7l9 7 9-7" strokeLinecap="round" />
  </svg>
);
export function Login({ onEnter }: {
  onEnter: (guest: boolean, name: string, account: string | null) => void;
}) {
  const s = useSession();
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const entered = useRef(false);

  // Ready (fresh login, or Privy restored an earlier one): show the account once, then go in.
  // No cleanup on purpose: StrictMode's second pass must not cancel the timer.
  useEffect(() => {
    if (s.status !== "ready" || !s.address || entered.current) return;
    entered.current = true;
    const address = s.address;
    setToast("Signed in");
    setTimeout(() => onEnter(false, "Commander", address), 900);
  }, [s.status, s.address, onEnter]);

  const busy = s.status === "loading" || s.status === "working" || s.status === "ready";
  const status =
    s.status === "loading" ? "Loading gameplay…"
    : s.status === "working" ? s.step || "Working…"
    : s.status === "ready" ? "Signed in"
    : null;
  // Sign-in not configured on this build: say so plainly to the player and keep guest play open.
  const signIn = (method: LoginMethod) => {
    if (s.status === "off") { setNotice("Sign-in isn't available right now. You can still play as a guest."); return; }
    setNotice(null);
    s.login(method);
  };
  const Method = ({ m, icon, children, gold }: { m: LoginMethod; icon: ReactNode; children: ReactNode; gold?: boolean }) => (
    <button className={`lg-btn${gold ? " gold" : ""}`} onClick={() => signIn(m)} disabled={busy}>
      <span className="lg-ico">{icon}</span><span>{children}</span>
    </button>
  );

  return (
    <TableScene className="login intro">
      <section className="lg-hero" aria-hidden="true">
        <div className="lg-bg" />
        <Ambient local embers={34} />
        <div className="lg-brand">
          <span className="sheen lg-emblem" style={{ "--art": "url(/assets/ui/emblem_helmet.webp)" } as CSSProperties}>
            <img src="/assets/ui/emblem_helmet.webp" alt="" draggable={false} />
          </span>
          <span className="sheen lg-word" style={{ "--art": "url(/assets/ui/logo_cipher.webp)" } as CSSProperties}>
            <img src="/assets/ui/logo_cipher.webp" alt="Cipher" draggable={false} />
          </span>
          <div className="lg-tag">STRATEGY <i>•</i> BLUFF <i>•</i> WIN</div>
        </div>
        <ul className="in-tips"><li>Watch which cards move: movers are never bombs or the HQ.</li><li>Every card you reveal is revealed to them too.</li><li>Win battles, climb the ranks.</li></ul>
      </section>
      <section className="lg-panel">
        <div className="lg-card">
          <img className="lg-mini" src="/assets/ui/logo_cipher.webp" alt="Cipher" draggable={false} />
          <h1><span>Welcome Back</span></h1>
          <p className="lg-sub">{JAM ? "Pick up a command and play." : "Sign in to keep your rank and progress."}</p>
          {!JAM && <Method m="google" gold icon={G}>Continue with Google</Method>}
          {!JAM && <Method m="email" icon={MAIL}>Continue with Email</Method>}
          {status && <div className="menu-note lg-status" role="status">{status}</div>}
          {s.status === "error" && (
            <>
              <div className="menu-note">{s.error}</div>
              <button className="text-btn" onClick={() => void s.logout()}>Sign out and try again</button>
            </>
          )}
          {notice && <div className="menu-note">{notice}</div>}
          {!JAM && <div className="in-or"><span>OR</span></div>}
          <button className="lg-btn guest" onClick={() => onEnter(true, "Guest", null)} disabled={s.status === "working" || s.status === "ready"}>
            <span className="lg-ico"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4.200" /><path d="M3.800 21c.4-4.600 3.700-7.200 8.200-7.200s7.800 2.600 8.200 7.200z" /></svg></span>
            <span>Play as Guest</span>
          </button>
          {!JAM && <small className="lg-fine">Guests can play, but ranked and saved progress need an account.</small>}
        </div>
      </section>
      {toast && <div className="login-toast">{toast}</div>}
    </TableScene>
  );
}
