// The wallet SDK's KeyStore, backed by the Privy-derived identity.
// The owner key comes from the login every time and is NEVER written to storage.
// Only the session key (restricted, short-lived) is kept in localStorage so a reload does not need a new session.
import type { KeyStore, StoredAccount, StoredSession } from "../wallet-sdk/index.ts";
import type { StarkIdentity } from "./identity.ts";

interface Kept { session?: StoredSession; username?: string }

export class PrivyKeyStore implements KeyStore {
  private readonly slot: string;
  constructor(private readonly id: StarkIdentity) {
    this.slot = `cipher-wallet:${id.address}`;
  }
  async load(): Promise<StoredAccount> {
    let kept: Kept = {};
    try { kept = JSON.parse(localStorage.getItem(this.slot) ?? "{}") as Kept; } catch { /* start clean */ }
    return { ownerPrivateKey: this.id.privateKey, publicKey: this.id.publicKey, address: this.id.address, ...kept };
  }
  async save(account: StoredAccount): Promise<void> {
    const kept: Kept = { ...(account.session ? { session: account.session } : {}), ...(account.username ? { username: account.username } : {}) };
    try { localStorage.setItem(this.slot, JSON.stringify(kept)); } catch { /* private mode: the session is simply not kept */ }
  }
  async clear(): Promise<void> {
    try { localStorage.removeItem(this.slot); } catch { /* ignore */ }
  }
}
