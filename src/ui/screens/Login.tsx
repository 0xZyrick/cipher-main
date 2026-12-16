// Login: logo, then Sign in or Play as Guest, centred. Guests go straight to deploy; sign-in opens the home screen.
import { useEffect, useRef, useState } from "react";
import { Brass, TableScene } from "../components.tsx";
import { useSession } from "../../chain/session.tsx";

export function Login({ onEnter, onInstall, installMessage, installed }: {
  onEnter: (guest: boolean, name: string, wallet: string | null) => void;
  onInstall: () => void;
  installMessage: string | null;
  installed: boolean;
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
  const label =
    s.status === "loading" ? "Starting sign-in…"
    : s.status === "working" ? s.step || "Working…"
    : s.status === "ready" ? "Signed in"
    : "Sign in with Google";
  // Sign-in not configured on this build: say so plainly to the player and keep guest play open.
  const signIn = () => {
    if (s.status === "off") { setNotice("Sign-in unavailable"); return; }
    setNotice(null);
    s.login();
  };

  return (
    <TableScene className="login">
      <div className="login-logo">
        <img className="logo" src="/assets/logo/cipher-emblem.webp" alt="Cipher: Field Command" draggable={false} />
      </div>
      <div className="login-form menu-col">
        <Brass kind="big" onClick={signIn} disabled={busy}>{label}</Brass>
        {s.status === "error" && (
          <>
            <div className="menu-note">{s.error}</div>
            <button className="text-btn" onClick={() => void s.logout()}>Sign out and try again</button>
          </>
        )}
        {notice && <div className="menu-note">{notice}</div>}
        <Brass kind="big" onClick={() => onEnter(true, "Guest", null)} disabled={s.status === "working" || s.status === "ready"}>Play as Guest</Brass>
        <Brass kind="alt" onClick={onInstall} disabled={installed}>{installed ? "Already installed" : "Add to Home Screen"}</Brass>
        {installMessage && <div className="menu-note" role="status">{installMessage}</div>}
      </div>
      {toast && <div className="wallet-toast">{toast}</div>}
    </TableScene>
  );
}
