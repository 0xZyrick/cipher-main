// Where ratings live. The game only talks to RatingBackend, so local, Firestore or the contract are interchangeable.
import { CURRENT_SEASON, START_RATING, applyResult, type Result } from "./elo.ts";

export interface PlayerRating {
  id: string; // wallet address
  name: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  season: string; // last season this player played ranked
  updatedAt: number;
}
export interface MatchRecord {
  id: string; // match reference
  playerId: string;
  season: string;
  opponentId: string;
  opponentName: string;
  opponentRating: number;
  result: Result;
  before: number;
  after: number;
  delta: number;
  ts: number;
}
export type BoardScope = "global" | "season";

export interface RatingBackend {
  readonly kind: "local" | "firestore";
  getPlayer(id: string, name: string): Promise<PlayerRating>;
  /** Persist the new player row and its match record together. */
  commit(player: PlayerRating, match: MatchRecord): Promise<void>;
  top(scope: BoardScope, limit: number, season?: string): Promise<PlayerRating[]>;
  history(playerId: string, limit: number): Promise<MatchRecord[]>;
  /** Players ordered above this rating (for "your position"). */
  countAbove(rating: number, scope: BoardScope, season?: string): Promise<number>;
}

export const newPlayer = (id: string, name: string): PlayerRating => ({
  id, name, rating: START_RATING, wins: 0, losses: 0, draws: 0, season: CURRENT_SEASON, updatedAt: Date.now(),
});

/** Settle one ranked match against a fixed-rating opponent. Pure: returns the new rows, writes nothing. */
export function settleMatch(
  player: PlayerRating,
  opp: { id: string; name: string; rating: number },
  result: Result,
  ref: string,
): { player: PlayerRating; match: MatchRecord } {
  const { after, delta } = applyResult(player.rating, opp.rating, result);
  const ts = Date.now();
  return {
    player: {
      ...player,
      rating: after,
      wins: player.wins + (result === "win" ? 1 : 0),
      losses: player.losses + (result === "loss" ? 1 : 0),
      draws: player.draws + (result === "draw" ? 1 : 0),
      season: CURRENT_SEASON,
      updatedAt: ts,
    },
    match: {
      id: ref, playerId: player.id, season: CURRENT_SEASON, opponentId: opp.id, opponentName: opp.name,
      opponentRating: opp.rating, result, before: player.rating, after, delta, ts,
    },
  };
}

// ---------- local backend: this browser only; the default until Firestore is configured ----------
const PK = "cfc_rating_players_v1";
const MK = "cfc_rating_matches_v1";
const read = <T,>(k: string): T[] => { try { return JSON.parse(localStorage.getItem(k) ?? "[]") as T[]; } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const byRating = (a: PlayerRating, b: PlayerRating) => b.rating - a.rating || a.updatedAt - b.updatedAt;
const inScope = (p: PlayerRating, scope: BoardScope, season: string) => scope === "global" || p.season === season;

export const localBackend: RatingBackend = {
  kind: "local",
  async getPlayer(id, name) {
    const found = read<PlayerRating>(PK).find((p) => p.id === id);
    return found ? { ...found, name: name || found.name } : newPlayer(id, name);
  },
  async commit(player, match) {
    const all = read<PlayerRating>(PK).filter((p) => p.id !== player.id);
    write(PK, [...all, player]);
    write(MK, [match, ...read<MatchRecord>(MK)].slice(0, 500));
  },
  async top(scope, limit, season = CURRENT_SEASON) {
    return read<PlayerRating>(PK).filter((p) => inScope(p, scope, season)).sort(byRating).slice(0, limit);
  },
  async history(playerId, limit) {
    return read<MatchRecord>(MK).filter((m) => m.playerId === playerId).slice(0, limit);
  },
  async countAbove(rating, scope, season = CURRENT_SEASON) {
    return read<PlayerRating>(PK).filter((p) => inScope(p, scope, season) && p.rating > rating).length;
  },
};

// ---------- Firestore backend: global leaderboard. Switch on with VITE_RATING_BACKEND=firestore ----------
// NOTE: a browser that writes its own rating can lie. Until results are signed by the match server (or settled on
// the contract, see docs/RATING_CONTRACT.md) lock the rules down so a player can only touch their own rows.
async function firestoreBackend(): Promise<RatingBackend> {
  const [{ getApps, initializeApp }, fs] = await Promise.all([import("firebase/app"), import("firebase/firestore")]);
  const app = getApps()[0] ?? initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  });
  const db = fs.getFirestore(app);
  const players = fs.collection(db, "ratings");
  const matches = fs.collection(db, "rating_matches");
  const scoped = (scope: BoardScope, season: string) =>
    scope === "season" ? [fs.where("season", "==", season)] : [];
  return {
    kind: "firestore",
    async getPlayer(id, name) {
      const snap = await fs.getDoc(fs.doc(players, id));
      return snap.exists() ? { ...(snap.data() as PlayerRating), name: name || (snap.data() as PlayerRating).name } : newPlayer(id, name);
    },
    async commit(player, match) {
      const batch = fs.writeBatch(db);
      batch.set(fs.doc(players, player.id), player);
      batch.set(fs.doc(matches, `${player.id}_${match.id}`), match);
      await batch.commit();
    },
    async top(scope, limit, season = CURRENT_SEASON) {
      const q = fs.query(players, ...scoped(scope, season), fs.orderBy("rating", "desc"), fs.limit(limit));
      return (await fs.getDocs(q)).docs.map((d) => d.data() as PlayerRating);
    },
    async history(playerId, limit) {
      const q = fs.query(matches, fs.where("playerId", "==", playerId), fs.orderBy("ts", "desc"), fs.limit(limit));
      return (await fs.getDocs(q)).docs.map((d) => d.data() as MatchRecord);
    },
    async countAbove(rating, scope, season = CURRENT_SEASON) {
      const q = fs.query(players, ...scoped(scope, season), fs.where("rating", ">", rating));
      return (await fs.getCountFromServer(q)).data().count;
    },
  };
}

let backend: Promise<RatingBackend> | null = null;
/** The configured backend; falls back to local if Firestore is off or fails to start. */
export function ratings(): Promise<RatingBackend> {
  backend ??= (async () => {
    if (import.meta.env.VITE_RATING_BACKEND === "firestore" && import.meta.env.VITE_FIREBASE_PROJECT_ID) {
      try { return await firestoreBackend(); } catch { /* fall through */ }
    }
    return localBackend;
  })();
  return backend;
}
