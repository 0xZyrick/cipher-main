// One Google login -> one Stark account, on every device.
// The Privy embedded wallet signs a fixed message; the signature is the seed of the Stark key.
// Same login -> same signature -> same key -> same address. The signature and the key never leave memory.
import { ec } from "starknet";
import { computeAccountAddress } from "../wallet-sdk/index.ts";

/** Signed by the Privy wallet. Changing this text changes every player's account. */
export const OWNER_KEY_MESSAGE = "Cipher owner key v1";

/** Account class the address is computed from. Must be the class the wallet SDK deploys; override with VITE_ACCOUNT_CLASS_HASH. */
export const ACCOUNT_CLASS_HASH: string =
  import.meta.env.VITE_ACCOUNT_CLASS_HASH ?? "0x7e3c10826250f67a564f6896375af6c12e1c1795d46373f17288479964bd197";

export interface StarkIdentity {
  /** Hex private key. Keep in memory only. */
  privateKey: string;
  publicKey: string;
  address: string;
}

export function deriveIdentity(signature: string): StarkIdentity {
  const privateKey = "0x" + ec.starkCurve.grindKey(signature);
  const publicKey = ec.starkCurve.getStarkKey(privateKey);
  // the wallet SDK's own function, so the address is exactly the one it would compute
  const address = computeAccountAddress(ACCOUNT_CLASS_HASH, publicKey);
  return { privateKey, publicKey, address };
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
