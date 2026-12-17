// Ratings come from the game contract. The match server indexes its events for the leaderboard; the browser only reads.
import { rankFor } from "./elo.ts";
import { BOTS, START_RATING, type Result } from "./elo.ts";

export interface PlayerRating { id: string; name: string; rating: number; wins: number; losses: number; draws: number }
export interface MatchRecord { id: string; opponentName: string; result: Result; delta: number }
export interface Profile { player: PlayerRating; position: number; history: MatchRecord[] }
export { rankFor };

const base = () => (import.meta.env.VITE_MATCH_URL ?? "").replace(/\/+$/, "");
export const boardAvailable = () => !!base();
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** The server writes addresses without leading zeros. */
export const sameAddress = (a: string, b: string) => BigInt(a) === BigInt(b);

async function get<T>(path: string): Promise<T> {
  if (!base()) throw new Error("VITE_MATCH_URL is not set");
  const res = await fetch(base() + path);
  if (!res.ok) throw new Error(`match server answered ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchProfile(id: string, name: string): Promise<Profile> {
  const r = await get<{ rating: number; wins: number; losses: number; position: number; history: { matchId: number; delta: number; bot: number }[] }>(`/v1/players/${id}`);
  return {
    player: { id, name, rating: r.rating ?? START_RATING, wins: r.wins, losses: r.losses, draws: 0 },
    position: r.position,
    history: r.history.map((h) => ({ id: `${h.matchId}:${h.delta}`, opponentName: BOTS[h.bot]?.name ?? "Bot", result: h.delta >= 0 ? "win" : "loss", delta: h.delta })),
  };
}

export async function fetchTop(): Promise<PlayerRating[]> {
  const r = await get<{ top: { address: string; name: string | null; rating: number; wins: number; losses: number }[] }>("/v1/leaderboard");
  return r.top.map((p) => ({ id: p.address, name: p.name ?? short(p.address), rating: p.rating, wins: p.wins, losses: p.losses, draws: 0 }));
}
