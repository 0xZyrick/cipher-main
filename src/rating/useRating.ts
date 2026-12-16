import { useCallback, useEffect, useState } from "react";
import type { Result } from "./elo.ts";
import { ratings, settleMatch, type MatchRecord, type PlayerRating } from "./store.ts";

/** The signed-in player's rating row, plus `settle` to record a finished ranked match. Guests have no rating. */
export function useRating(id: string | null, name: string) {
  const [player, setPlayer] = useState<PlayerRating | null>(null);
  useEffect(() => {
    if (!id) { setPlayer(null); return; }
    let dead = false;
    void ratings().then((b) => b.getPlayer(id, name)).then((p) => { if (!dead) setPlayer(p); });
    return () => { dead = true; };
  }, [id, name]);

  const settle = useCallback(async (opp: { id: string; name: string; rating: number }, result: Result, ref: string): Promise<{ player: PlayerRating; match: MatchRecord } | null> => {
    if (!id) return null;
    const b = await ratings();
    const out = settleMatch(await b.getPlayer(id, name), opp, result, ref);
    await b.commit(out.player, out.match);
    setPlayer(out.player);
    return out;
  }, [id, name]);

  return { player, settle };
}
