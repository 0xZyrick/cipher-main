import { useCallback, useEffect, useState } from "react";
import { fetchProfile, type PlayerRating } from "./store.ts";

/** The signed-in player's onchain rating. Guests have none. `refresh` rereads it after a ranked match. */
export function useRating(id: string | null, name: string) {
  const [player, setPlayer] = useState<PlayerRating | null>(null);
  const refresh = useCallback(async (): Promise<PlayerRating | null> => {
    if (!id) { setPlayer(null); return null; }
    try {
      const p = (await fetchProfile(id, name)).player;
      setPlayer(p);
      return p;
    } catch (e) {
      console.error("Could not read the rating", e);
      return null;
    }
  }, [id, name]);
  useEffect(() => { setPlayer(null); void refresh(); }, [refresh]);
  return { player, refresh };
}
