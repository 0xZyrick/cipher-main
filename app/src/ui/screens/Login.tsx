// Login: split screen on desktop (logo left, sign-in right), stacked on phones.
// A wallet is created silently underneath (D10 stub) and announced once.
import { useState } from "react";
import { Brass } from "../components.tsx";

const fakeWallet = () => "0x" + Array.from({ length: 8 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");

export function Login({ onEnter }: { onEnter: (guest: boolean, name: string) => void }) {
  const [toast, setToast] = useState<string | null>(null);

  const enter = (guest: boolean, name: string) => {
    setToast(`Wallet linked silently: ${fakeWallet()}… (stub)`);
    setTimeout(() => onEnter(guest, name), 1100);
  };

  return (
    <div className="screen split">
      <section className="split-art">
        <img className="logo" src="/assets/logo.webp" alt="Cipher: Field Command" />
        <p className="tagline">Hidden ranks. One headquarters.<br />Find theirs before they find yours.</p>
      </section>
      <section className="split-form">
        <div className="menu-col">
          <h2 className="form-title">Report for duty</h2>
          <Brass kind="big" onClick={() => enter(true, "Guest")}>Play as Guest</Brass>
          <Brass onClick={() => enter(false, "Commander")}>Sign in with Field ID</Brass>
          <Brass onClick={() => enter(false, "Commander")}>Sign in with Google</Brass>
          <div className="menu-note">Guest play launches a guided first battle.</div>
        </div>
      </section>
      {toast && <div className="wallet-toast">{toast}</div>}
    </div>
  );
}
