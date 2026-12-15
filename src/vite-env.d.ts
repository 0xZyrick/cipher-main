/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Privy App ID (public). Never put the App Secret in the front end. */
  readonly VITE_PRIVY_APP_ID?: string;
  /** Account class hash the Stark address is computed from. Defaults to the wallet SDK's account. */
  readonly VITE_ACCOUNT_CLASS_HASH?: string;
  /** Sepolia RPC. The key is visible to the browser: testnet only. */
  readonly VITE_RPC_URL?: string;
  /** Sponsor gateway base URL (port 8791), without /v1/cipher. */
  readonly VITE_GATEWAY_URL?: string;
  /** Match server base URL (port 8790). */
  readonly VITE_MATCH_URL?: string;
  /** CipherGame address. Defaults to the Sepolia deployment. */
  readonly VITE_GAME_ADDRESS?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
