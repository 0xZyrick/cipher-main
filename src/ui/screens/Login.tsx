// Login: split screen on desktop (logo left, sign-in right), stacked on phones.
// Google sign-in goes through Privy and ends with a real Stark account address. Guest play stays offline.
import { useEffect, useRef, useState } from "react";
import { Brass } from "../components.tsx";
import { shortAddress } from "../../chain/identity.ts";
import { useSession } from "../../chain/session.tsx";

export function Login({ onEnter }: { onEnter: (guest: boolean, name: string, wallet: string | null) => void }) {
  const s = useSession();
  const [toast, setToast] = useState<string | null>(null);
  const entered = useRef(false);

  // Ready (fresh login, or Privy restored an earlier one): show the account once, then go in.
  // No cleanup on purpose: StrictMode's second pass must not cancel the timer.
  useEffect(() => {
    if (s.status !== "ready" || !s.address || entered.current) return;
    entered.current = true;
    const address = s.address;
    setToast(`Account ready: ${shortAddress(address)}`);
    setTimeout(() => onEnter(false, "Commander", address), 900);
  }, [s.status, s.address, onEnter]);

  const busy = s.status === "loading" || s.status === "working" || s.status === "ready";
  const label =
    s.status === "off" ? "Sign in with Google (not set up)"
    : s.status === "loading" ? "Starting sign-in…"
    : s.status === "working" ? s.step || "Working…"
    : s.status === "ready" ? "Signed in"
    : "Sign in with Google";

  return (
    <div className="screen split">
      <section className="split-art">
        <img className="logo" src="/assets/logo.webp" alt="Cipher: Field Command" />
        <p className="tagline">Hidden ranks. One headquarters.<br />Find theirs before they find yours.</p>
      </section>
      <section className="split-form">
        <div className="menu-col">
          <h2 className="form-title">Report for duty</h2>
          <Brass kind="big" onClick={s.login} disabled={s.status === "off" || busy}>{label}</Brass>
          {s.status === "error" && (
            <>
              <div className="menu-note">{s.error}</div>
              <button className="text-btn" onClick={() => void s.logout()}>Sign out and try again</button>
            </>
          )}
          {s.status === "off" && <div className="menu-note">Add VITE_PRIVY_APP_ID to .env.local and restart the dev server.</div>}
          <Brass onClick={() => onEnter(true, "Guest", null)} disabled={s.status === "working" || s.status === "ready"}>Play as Guest</Brass>
          <div className="menu-note">Your Google login gives the same Cipher account on every device. Guest play is offline practice with a guided first battle.</div>
        </div>
      </section>
      {toast && <div className="wallet-toast">{toast}</div>}
    </div>
  );
}
