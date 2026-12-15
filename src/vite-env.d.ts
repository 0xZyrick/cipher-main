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
  /** Public Firebase web app API key; never use a service account key in the browser. */
  readonly VITE_FIREBASE_API_KEY?: string;
  /** Firebase web app auth domain. */
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  /** Firebase project ID. */
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  /** Firebase storage bucket. */
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  /** Firebase Cloud Messaging sender ID. */
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  /** Firebase web app ID. */
  readonly VITE_FIREBASE_APP_ID?: string;
  /** Google Analytics measurement ID for the Firebase web app. */
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
