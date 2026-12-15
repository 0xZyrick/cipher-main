export { EmbeddedWallet } from "./wallet.js";
export type { SessionInfo, SessionPolicy, WalletConfig, WalletOptions } from "./wallet.js";
export { LocalStorageKeyStore, MemoryKeyStore } from "./keystore.js";
export type { KeyStore, StoredAccount, StoredSession } from "./keystore.js";
export { HttpIdentityClient } from "./identity.js";
export type { ClaimRequest, IdentityClient } from "./identity.js";
export { IdentityError, NoAccountError, NoActiveSessionError, SessionPolicyError } from "./errors.js";
export { SessionSigner } from "./session-signer.js";
export { USERNAME_RE, claimMessageHash, computeAccountAddress, signClaim, verifyStarkSignature } from "./identity-proof.js";
