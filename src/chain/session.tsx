// The login layer. Wraps the app in Privy and turns "signed in with Google" into a Stark identity.
//
//   signed-out -> (Google login) -> working: make the embedded wallet if missing, sign the owner message TWICE,
//   refuse if the two signatures differ -> ready: address known, key held in memory.
//
// Signing twice on every login is the built-in check that Privy gives a stable signature. If it ever fails,
// the account would change on each login, so we stop instead of creating a different account.
import { PrivyProvider, getAccessToken, useCreateWallet, usePrivy, useSignMessage, useWallets } from "@privy-io/react-auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OWNER_KEY_MESSAGE, deriveIdentity, type StarkIdentity } from "./identity.ts";
import { humanError } from "../errors.ts";

export type SessionStatus = "off" | "loading" | "signed-out" | "working" | "ready" | "error";

export type LoginMethod = "google" | "email";

export interface Session {
  status: SessionStatus;
  /** What the "working" state is doing, for the login screen. */
  step: string;
  error: string | null;
  address: string | null;
  email: string | null;
  login: (method?: LoginMethod) => void;
  logout: () => Promise<void>;
  /** Privy access token for the match server (Authorization: Bearer ...). Null when signed out. */
  accessToken: () => Promise<string | null>;
  /** The Stark identity (owner key included), for the wallet SDK. Memory only; null until ready. */
  identity: () => StarkIdentity | null;
}

const OFF: Session = {
  status: "off", step: "", error: null, address: null, email: null,
  login: () => undefined, logout: async () => undefined, accessToken: async () => null, identity: () => null,
};

const Ctx = createContext<Session>(OFF);
export const useSession = () => useContext(Ctx);

const APP_ID = import.meta.env.VITE_PRIVY_APP_ID;

export function SessionProvider({ children }: { children: ReactNode }) {
  if (!APP_ID) return <Ctx.Provider value={OFF}>{children}</Ctx.Provider>;
  return (
    <PrivyProvider
      appId={APP_ID}
      config={{
        appearance: { theme: "dark" },
        loginMethods: ["google", "email"],
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
      }}
    >
      <Derive>{children}</Derive>
    </PrivyProvider>
  );
}

function Derive({ children }: { children: ReactNode }) {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { createWallet } = useCreateWallet();
  const { signMessage } = useSignMessage();

  const [identity, setIdentity] = useState<StarkIdentity | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef<StarkIdentity | null>(null);
  const busy = useRef<string | null>(null); // which wallet is being worked on (survives StrictMode's double effect)

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address ?? null;

  useEffect(() => {
    if (!ready) return;
    if (!authenticated) {
      idRef.current = null;
      busy.current = null;
      setIdentity(null);
      setError(null);
      setStep("");
      return;
    }
    if (!walletsReady) return;
    if (!embeddedAddress) {
      if (busy.current === "create") return;
      busy.current = "create";
      setStep("Loading gameplay…");
      createWallet().catch((e: unknown) => {
        busy.current = null;
        console.error("Could not create the embedded wallet", e);
        setError(humanError(e));
      });
      return;
    }
    if (busy.current === embeddedAddress) return;
    busy.current = embeddedAddress;
    setError(null);
    setStep("Loading gameplay…");
    const sign = () => signMessage({ message: OWNER_KEY_MESSAGE }, { uiOptions: { showWalletUIs: false }, address: embeddedAddress });
    (async () => {
      const first = await sign();
      const second = await sign();
      if (first.signature !== second.signature) {
        throw new Error("Privy returned two different signatures for the same message, so your account would change on every login. Sign-in with Privy cannot be used for the account key.");
      }
      const id = deriveIdentity(first.signature);
      idRef.current = id;
      setIdentity(id);
      setStep("");
    })().catch((e: unknown) => {
      busy.current = null;
      console.error("Could not securely prepare the account", e);
      setError(humanError(e));
    });
  }, [ready, authenticated, walletsReady, embeddedAddress, createWallet, signMessage]);

  const doLogout = useCallback(async () => {
    idRef.current = null;
    busy.current = null;
    setIdentity(null);
    await logout();
  }, [logout]);

  const status: SessionStatus = !ready ? "loading" : !authenticated ? "signed-out" : error ? "error" : identity ? "ready" : "working";

  const value = useMemo<Session>(() => ({
    status,
    step,
    error,
    address: identity?.address ?? null,
    email: user?.google?.email ?? null,
    login: (method) => (method ? login({ loginMethods: [method] }) : login()),
    logout: doLogout,
    accessToken: () => getAccessToken(),
    identity: () => idRef.current,
  }), [status, step, error, identity, user, login, doLogout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
