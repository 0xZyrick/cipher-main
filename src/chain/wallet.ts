// Opens the SDK wallet for the signed-in identity and makes sure a game session exists.
import { RpcProvider, hash } from "starknet";
import { EmbeddedWallet } from "../wallet-sdk/index.ts";
import { ACCOUNT_CLASS_HASH, type StarkIdentity } from "./identity.ts";
import { GAME_ADDRESS, GAME_ENTRYPOINTS, STRK, chainConfig } from "./config.ts";
import { PrivyKeyStore } from "./keystore.ts";

const SESSION_SECONDS = 4 * 3600;
const SESSION_CALLS = 40;

export async function openWallet(id: StarkIdentity): Promise<EmbeddedWallet> {
  const c = chainConfig();
  return EmbeddedWallet.open(
    { rpcUrl: c.rpcUrl, accountClassHash: ACCOUNT_CLASS_HASH, paymasterUrl: c.paymasterUrl, tokenAddress: STRK },
    { keyStore: new PrivyKeyStore(id) },
  );
}

/** One sponsored transaction the first time (it also deploys the account). Later visits reuse the stored session. */
export async function ensureSession(wallet: EmbeddedWallet): Promise<void> {
  const session = wallet.getSession();
  // renewed when it is nearly used up, or was made before an entrypoint was added
  if (wallet.hasActiveSession() && session && BigInt(session.target) === BigInt(GAME_ADDRESS)
    && session.callsUsed + 2 <= session.maxCalls && GAME_ENTRYPOINTS.every((e) => session.entrypoints.includes(e))) return;
  await wallet.createSession({ target: GAME_ADDRESS, entrypoints: GAME_ENTRYPOINTS, ttlSeconds: SESSION_SECONDS, maxCalls: SESSION_CALLS });
}

interface Receipt { execution_status?: string; revert_reason?: string; events?: { from_address: string; keys: string[] }[] }

/** Waits for a transaction and returns its receipt; throws with the revert reason if it failed. */
export async function confirmed(txHash: string): Promise<Receipt> {
  const provider = new RpcProvider({ nodeUrl: chainConfig().rpcUrl });
  const r = (await provider.waitForTransaction(txHash)) as unknown as Receipt;
  if (r.execution_status === "REVERTED") throw new Error(`The transaction was reverted: ${r.revert_reason ?? "no reason given"}`);
  return r;
}

/** The match id from the MatchStarted event. */
export function startedMatchId(r: Receipt): number {
  const sel = BigInt(hash.getSelectorFromName("MatchStarted"));
  const ev = r.events?.find((e) => BigInt(e.from_address) === BigInt(GAME_ADDRESS) && e.keys.length >= 2 && BigInt(e.keys[0]!) === sel);
  if (!ev) throw new Error("start_match went through but no MatchStarted event was found");
  return Number(BigInt(ev.keys[1]!));
}
