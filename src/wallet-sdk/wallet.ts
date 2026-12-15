import {
  Account,
  CallData,
  PaymasterRpc,
  RpcProvider,
  Signer,
  cairo,
  ec,
  hash,
  num,
  stark,
  uint256,
  type Call,
} from "starknet";
import { IdentityError, NoAccountError, NoActiveSessionError, SessionPolicyError } from "./errors.js";
import { HttpIdentityClient, type IdentityClient } from "./identity.js";
import { USERNAME_RE, computeAccountAddress, signClaim } from "./identity-proof.js";
import { MemoryKeyStore, type KeyStore, type StoredAccount, type StoredSession } from "./keystore.js";
import { SessionSigner } from "./session-signer.js";

export interface WalletConfig {
  rpcUrl: string;
  /** Class hash of the SessionAccount (deployments/sepolia.json). */
  accountClassHash: string;
  /** Sponsor gateway project URL, e.g. https://gateway.example/v1/zap. */
  paymasterUrl: string;
  /** ERC-20 used for getBalance (STRK). */
  tokenAddress: string;
  /** services/account-service base URL. Optional: only needed for usernames. */
  identityUrl?: string;
}

export interface WalletOptions {
  keyStore?: KeyStore;
  identity?: IdentityClient;
  fetch?: typeof fetch;
  /** Seconds since epoch. Injectable for tests. */
  now?: () => number;
  /** Waits until a transaction is accepted. Defaults to provider.waitForTransaction. */
  waitForTransaction?: (txHash: string) => Promise<void>;
}

export interface SessionPolicy {
  /** The one contract the session may call (e.g. the ZAP match contract). */
  target: string;
  entrypoints: string[];
  ttlSeconds: number;
  maxCalls: number;
}

export interface SessionInfo {
  publicKey: string;
  validUntil: number;
  target: string;
  entrypoints: string[];
  maxCalls: number;
  callsUsed: number;
}

/** Seconds of clock skew tolerated before a session is treated as expired client-side. */
const SKEW = 30;

export class EmbeddedWallet {
  private constructor(
    private readonly config: WalletConfig,
    private readonly keyStore: KeyStore,
    private readonly identity: IdentityClient | null,
    private readonly now: () => number,
    private readonly waitFn: (hash: string) => Promise<void>,
    private account: StoredAccount | null,
  ) {}

  /** Loads an existing account from the key store, if there is one. */
  static async open(config: WalletConfig, opts: WalletOptions = {}): Promise<EmbeddedWallet> {
    const keyStore = opts.keyStore ?? new MemoryKeyStore();
    const identity =
      opts.identity ?? (config.identityUrl ? new HttpIdentityClient(config.identityUrl, opts.fetch) : null);
    const provider = new RpcProvider({ nodeUrl: config.rpcUrl });
    const waitFn =
      opts.waitForTransaction ??
      (async (h: string) => {
        await provider.waitForTransaction(h);
      });
    return new EmbeddedWallet(
      config,
      keyStore,
      identity,
      opts.now ?? (() => Math.floor(Date.now() / 1000)),
      waitFn,
      await keyStore.load(),
    );
  }

  // ---- identity ----

  get address(): string | null {
    return this.account?.address ?? null;
  }
  get username(): string | null {
    return this.account?.username ?? null;
  }
  /** A guest has an account but has not claimed a username. */
  get isGuest(): boolean {
    return this.account !== null && !this.account.username;
  }

  /** Creates a guest account: a fresh owner key and its counterfactual address. Idempotent. */
  async createAccount(): Promise<string> {
    if (this.account) return this.account.address;
    const ownerPrivateKey = stark.randomAddress();
    const publicKey = ec.starkCurve.getStarkKey(ownerPrivateKey);
    this.account = {
      ownerPrivateKey,
      publicKey,
      address: computeAccountAddress(this.config.accountClassHash, publicKey),
    };
    await this.keyStore.save(this.account);
    return this.account.address;
  }

  /** Convenience: guest account plus username in one go. */
  async register(username: string): Promise<string> {
    const address = await this.createAccount();
    await this.claimUsername(username);
    return address;
  }

  /** Upgrades a guest to a named account. The address, funds, entitlements and sessions are unchanged. */
  async claimUsername(username: string): Promise<void> {
    const acct = this.need();
    if (!this.identity) throw new IdentityError("identityUrl is not configured");
    if (!USERNAME_RE.test(username)) {
      throw new IdentityError("username must be 3-20 characters: a-z, 0-9, underscore");
    }
    if (acct.username === username) return;
    await this.identity.claimUsername({
      address: acct.address,
      publicKey: acct.publicKey,
      username,
      signature: signClaim(acct.ownerPrivateKey, acct.address, username),
    });
    acct.username = username;
    await this.keyStore.save(acct);
  }

  // ---- chain ----

  async isDeployed(): Promise<boolean> {
    try {
      await this.provider().getClassHashAt(this.need().address);
      return true;
    } catch (e: any) {
      if (String(e?.message ?? e).includes("Contract not found") || e?.baseError?.code === 20) return false;
      throw e;
    }
  }

  async getBalance(): Promise<bigint> {
    const res = await this.provider().callContract({
      contractAddress: this.config.tokenAddress,
      entrypoint: "balance_of",
      calldata: [this.need().address],
    });
    return uint256.uint256ToBN({ low: res[0]!, high: res[1]! });
  }

  /** Sponsored deployment of the account (no STRK needed). A no-op if already deployed. */
  async deployAccount(): Promise<void> {
    if (await this.isDeployed()) return;
    const hashHex = await this.ownerAccount().executePaymasterTransaction([], {
      feeMode: { mode: "sponsored" },
      deploymentData: this.deploymentData(),
    });
    await this.waitFn(hashHex.transaction_hash);
  }

  // ---- sessions ----

  getSession(): SessionInfo | null {
    const s = this.account?.session;
    if (!s) return null;
    const { privateKey: _omit, ...info } = s;
    return info;
  }

  hasActiveSession(): boolean {
    const s = this.account?.session;
    return !!s && s.validUntil > this.now() + SKEW;
  }

  /**
   * Owner-signed, sponsored: registers a restricted session key on the account (deploying the account in
   * the same transaction if needed). After this, execute() needs no approval.
   */
  async createSession(policy: SessionPolicy): Promise<SessionInfo> {
    const acct = this.need();
    if (policy.entrypoints.length === 0 || policy.maxCalls <= 0 || policy.ttlSeconds <= 0) {
      throw new SessionPolicyError("session needs entrypoints, a positive ttl and a positive maxCalls");
    }
    const privateKey = stark.randomAddress();
    const publicKey = ec.starkCurve.getStarkKey(privateKey);
    const validUntil = this.now() + policy.ttlSeconds;

    const call: Call = {
      contractAddress: acct.address,
      entrypoint: "create_session",
      calldata: CallData.compile({
        session_pubkey: publicKey,
        valid_until: validUntil,
        max_calls: policy.maxCalls,
        target: policy.target,
        selectors: policy.entrypoints.map((n) => hash.getSelectorFromName(n)),
      }),
    };
    const deployed = await this.isDeployed();
    const res = await this.ownerAccount().executePaymasterTransaction([call], {
      feeMode: { mode: "sponsored" },
      ...(deployed ? {} : { deploymentData: this.deploymentData() }),
    });
    await this.waitFn(res.transaction_hash);

    const session: StoredSession = {
      privateKey,
      publicKey,
      validUntil,
      target: policy.target,
      entrypoints: [...policy.entrypoints],
      maxCalls: policy.maxCalls,
      callsUsed: 0,
    };
    acct.session = session;
    await this.keyStore.save(acct);
    return this.getSession()!;
  }

  /** Revokes the session on-chain (owner-signed, sponsored) and forgets it locally. */
  async revokeSession(): Promise<void> {
    const acct = this.need();
    const s = acct.session;
    if (!s) return;
    const res = await this.ownerAccount().executePaymasterTransaction(
      [{ contractAddress: acct.address, entrypoint: "revoke_session", calldata: CallData.compile({ session_pubkey: s.publicKey }) }],
      { feeMode: { mode: "sponsored" } },
    );
    await this.waitFn(res.transaction_hash);
    delete acct.session;
    await this.keyStore.save(acct);
  }

  /** Sponsored transaction signed by the session key. Checks the policy locally before any request. */
  async execute(calls: Call[]): Promise<{ transactionHash: string }> {
    const acct = this.need();
    const s = acct.session;
    if (!s) throw new NoActiveSessionError();
    if (s.validUntil <= this.now() + SKEW) throw new NoActiveSessionError("Session expired: call createSession() again");

    if (calls.length === 0) throw new SessionPolicyError("no calls");
    if (s.callsUsed + calls.length > s.maxCalls) throw new SessionPolicyError("session call limit reached");
    for (const c of calls) {
      if (BigInt(c.contractAddress) !== BigInt(s.target)) {
        throw new SessionPolicyError(`contract ${c.contractAddress} is outside the session`);
      }
      if (!s.entrypoints.includes(c.entrypoint)) {
        throw new SessionPolicyError(`entrypoint ${c.entrypoint} is outside the session`);
      }
    }

    const account = new Account({
      provider: this.provider(),
      address: acct.address,
      signer: new SessionSigner(s.privateKey, s.validUntil),
      paymaster: this.paymaster(),
    });
    const res = await account.executePaymasterTransaction(calls, { feeMode: { mode: "sponsored" } });
    s.callsUsed += calls.length;
    await this.keyStore.save(acct);
    return { transactionHash: res.transaction_hash };
  }

  /** Forgets this device's keys. Anything not backed up is unrecoverable. */
  async logout(): Promise<void> {
    this.account = null;
    await this.keyStore.clear();
  }

  // ---- internals ----

  private need(): StoredAccount {
    if (!this.account) throw new NoAccountError();
    return this.account;
  }

  private provider(): RpcProvider {
    return new RpcProvider({ nodeUrl: this.config.rpcUrl });
  }

  private paymaster(): PaymasterRpc {
    return new PaymasterRpc({ nodeUrl: this.config.paymasterUrl });
  }

  private ownerAccount(): Account {
    const a = this.need();
    return new Account({
      provider: this.provider(),
      address: a.address,
      signer: new Signer(a.ownerPrivateKey),
      paymaster: this.paymaster(),
    });
  }

  private deploymentData() {
    const a = this.need();
    return {
      address: a.address,
      class_hash: this.config.accountClassHash,
      salt: a.publicKey,
      calldata: [a.publicKey],
      version: 1 as const,
    };
  }
}

// re-exported so apps can build calldata without importing starknet twice
export { cairo, num };
