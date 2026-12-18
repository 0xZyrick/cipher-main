// Everything a duel needs from outside the game logic: chain reads, the relay over HTTP, and the saved game.
import { RpcProvider, hash } from "starknet";
import { GAME_ADDRESS, chainConfig } from "./config.ts";
import type { ChainDuel, DuelSave, Msg, Posted, Relay, Side } from "./duel.ts";

const hx = (x: string | number | bigint) => "0x" + BigInt(x).toString(16);
const provider = () => new RpcProvider({ nodeUrl: chainConfig().rpcUrl });

export async function readDuel(id: number): Promise<ChainDuel> {
  const f = await provider().callContract({ contractAddress: GAME_ADDRESS, entrypoint: "get_duel", calldata: [String(id)] });
  const n = (i: number) => Number(BigInt(f[i]!));
  return {
    creator: f[0]!, joiner: f[1]!, creatorRoot: f[2]!, joinerRoot: f[3]!, creatorKey: f[4]!, joinerKey: f[5]!, status: n(6), layout: n(7), mission: n(8),
    ranked: n(9) === 1, deadline: n(14), anchorN: n(15), anchorHash: f[16]!, waitingOn: n(17), clockEnd: n(18), demand: n(19),
  };
}
export const chainNow = async () => (await provider().getBlock("latest")).timestamp;
export const chainId = async () => hx(await provider().getChainId());

/** The duel id from the DuelCreated event of a confirmed create_duel. */
export function createdDuelId(r: { events?: { from_address: string; keys: string[] }[] }): number {
  const sel = BigInt(hash.getSelectorFromName("DuelCreated"));
  const ev = r.events?.find((e) => BigInt(e.from_address) === BigInt(GAME_ADDRESS) && e.keys.length >= 2 && BigInt(e.keys[0]!) === sel);
  if (!ev) throw new Error("create_duel went through but no DuelCreated event was found");
  return Number(BigInt(ev.keys[1]!));
}

export interface OpenDuel { id: number; creator: string; layout: number; mission: number; ranked: boolean; ratingGap: number; creatorRating: number; deadline: number }
export async function openDuels(): Promise<OpenDuel[]> {
  const res = await fetch(chainConfig().matchUrl + "/v1/duels/open");
  if (!res.ok) throw new Error(`match server answered ${res.status}`);
  return ((await res.json()) as { duels: OpenDuel[] }).duels;
}

/** The mailbox on the match server. It carries messages; it cannot make or change one. */
export const httpRelay = (): Relay => ({
  async post(duel: number, side: Side, body: Msg) {
    const res = await fetch(`${chainConfig().matchUrl}/v1/duels/${duel}/msg`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ side, body }) });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `relay answered ${res.status}`);
  },
  async poll(duel: number, after: number, waitSec: number): Promise<Posted[]> {
    const res = await fetch(`${chainConfig().matchUrl}/v1/duels/${duel}/msgs?after=${after}&wait=${waitSec}`);
    if (!res.ok) throw new Error(`relay answered ${res.status}`);
    return ((await res.json()) as { messages: Posted[] }).messages;
  },
});

// ---------- the saved game: the army, its salts and the move key never leave this device ----------
const KEY = (id: number) => `cipher.duel.${id}`;
const CURRENT = "cipher.duel.current";
export const saveDuel = (s: DuelSave) => { try { localStorage.setItem(KEY(s.id), JSON.stringify(s)); localStorage.setItem(CURRENT, String(s.id)); } catch { /* private mode */ } };
export const loadDuel = (id: number): DuelSave | null => { try { const t = localStorage.getItem(KEY(id)); return t ? (JSON.parse(t) as DuelSave) : null; } catch { return null; } };
export const currentDuelId = (): number | null => { try { const t = localStorage.getItem(CURRENT); return t ? Number(t) : null; } catch { return null; } };
export const forgetDuel = (id: number) => { try { localStorage.removeItem(KEY(id)); if (currentDuelId() === id) localStorage.removeItem(CURRENT); } catch { /* ignore */ } };

/** An invite link looks like  https://app/#duel=12:0xsecret . */
export function inviteFromHash(h = window.location.hash): { id: number; secret: string } | null {
  const m = /^#duel=(\d+):(0x[0-9a-fA-F]+)$/.exec(h);
  return m ? { id: Number(m[1]), secret: m[2]! } : null;
}
export const inviteLink = (id: number, secret: string) => `${window.location.origin}${window.location.pathname}#duel=${id}:${secret}`;
