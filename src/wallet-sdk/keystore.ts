export interface StoredSession {
  privateKey: string;
  publicKey: string;
  validUntil: number;
  target: string;
  entrypoints: string[];
  maxCalls: number;
  /** Client-side estimate of calls used, to fail early. The contract is the authority. */
  callsUsed: number;
}

export interface StoredAccount {
  ownerPrivateKey: string;
  publicKey: string;
  address: string;
  username?: string;
  session?: StoredSession;
}

/** Where the wallet keeps its keys. Swap this for passkey-backed storage later. */
export interface KeyStore {
  load(): Promise<StoredAccount | null>;
  save(account: StoredAccount): Promise<void>;
  clear(): Promise<void>;
}

export class MemoryKeyStore implements KeyStore {
  private value: StoredAccount | null = null;
  async load() {
    return this.value ? structuredClone(this.value) : null;
  }
  async save(account: StoredAccount) {
    this.value = structuredClone(account);
  }
  async clear() {
    this.value = null;
  }
}

/**
 * TESTNET ONLY. Private keys in localStorage are readable by any script running on the page and are
 * not encrypted. Use a passkey-backed KeyStore before anything of value depends on these keys.
 */
export class LocalStorageKeyStore implements KeyStore {
  constructor(
    private readonly storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = globalThis.localStorage,
    private readonly key = "embedded-wallet:v1",
  ) {}
  async load() {
    const raw = this.storage.getItem(this.key);
    return raw ? (JSON.parse(raw) as StoredAccount) : null;
  }
  async save(account: StoredAccount) {
    this.storage.setItem(this.key, JSON.stringify(account));
  }
  async clear() {
    this.storage.removeItem(this.key);
  }
}
