// A temporary account for playing without signing in. It lives in sessionStorage: it goes away with the tab, but
// survives the reload that Google sign-in can cause, so the guest's matches can still be linked to the real account.
import { ec, stark } from "starknet";
import { computeAccountAddress } from "../wallet-sdk/index.ts";
import { GAME_ADDRESS } from "./config.ts";
import { ACCOUNT_CLASS_HASH, type StarkIdentity } from "./identity.ts";
import { confirmed, ensureSession, openWallet } from "./wallet.ts";

const SLOT = "cipher-guest";
interface Guest extends StarkIdentity { played?: boolean }

const read = (): Guest | null => {
  try { return JSON.parse(sessionStorage.getItem(SLOT) ?? "null") as Guest | null; } catch { return null; }
};
let memory: Guest | null = null; // private mode: storage may refuse writes
const keep = (g: Guest) => {
  memory = g;
  try { sessionStorage.setItem(SLOT, JSON.stringify(g)); } catch { /* the guest then lasts until a reload */ }
};
const current = () => read() ?? memory;

export function guestIdentity(): StarkIdentity {
  const found = current();
  if (found) return found;
  const privateKey = stark.randomAddress();
  const publicKey = ec.starkCurve.getStarkKey(privateKey);
  const g = { privateKey, publicKey, address: computeAccountAddress(ACCOUNT_CLASS_HASH, publicKey) };
  keep(g);
  return g;
}

/** Call once a guest match is onchain: only then is there something to link. */
export function markGuestPlayed() {
  const g = current();
  if (g) keep({ ...g, played: true });
}

function forget(address: string) {
  memory = null;
  try { sessionStorage.removeItem(SLOT); localStorage.removeItem(`cipher-wallet:${address}`); } catch { /* ignore */ }
}

let linking: Promise<void> | null = null;
/** After sign-in: the guest account names the real one onchain, then its key is thrown away. Retried next time if it fails. */
export function linkGuest(account: string): Promise<void> {
  const g = current();
  if (!g?.played) return Promise.resolve();
  linking ??= (async () => {
    const wallet = await openWallet(g);
    await ensureSession(wallet);
    const tx = await wallet.execute([{ contractAddress: GAME_ADDRESS, entrypoint: "link_account", calldata: [account] }]);
    await confirmed(tx.transactionHash);
    forget(g.address);
  })().finally(() => { linking = null; });
  return linking;
}
