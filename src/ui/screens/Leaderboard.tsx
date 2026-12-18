// Command leaderboard: everyone ordered by the one rating. Your own position is always shown.
import { useEffect, useState } from "react";
import { Brass, TableScene } from "../components.tsx";
import { Insignia } from "../insignia.tsx";
import { rankFor } from "../../rating/elo.ts";
import { boardAvailable, fetchProfile, fetchTop, sameAddress, type PlayerRating } from "../../rating/store.ts";

export function Leaderboard({ me, onBack }: { me: PlayerRating | null; onBack: () => void }) {
  const [rows, setRows] = useState<PlayerRating[] | null>(null);
  const [position, setPosition] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const top = await fetchTop();
        const mine = me ? (await fetchProfile(me.id, me.name)).position : null;
        if (!dead) { setRows(top); setPosition(mine); setFailed(false); }
      } catch (e) {
        console.error("Could not load the leaderboard", e);
        if (!dead) { setRows([]); setFailed(true); }
      }
    })();
    return () => { dead = true; };
  }, [me?.id, me?.rating]);
  const isMe = (id: string) => !!me && sameAddress(id, me.id);
  const mine = rows?.some((r) => isMe(r.id));
  const Row = ({ p, pos }: { p: PlayerRating; pos: number }) => (
    <li className={isMe(p.id) ? "you" : ""}>
      <b className="pos">{String(pos).padStart(2, "0")}</b>
      <Insignia rank={rankFor(p.rating).id} size={38} />
      <span className="who"><b>{isMe(p.id) ? "You" : p.name}</b><small>{rankFor(p.rating).name}</small></span>
      <b className="rt"><img className="coin" src="/assets/ui/rp.webp" alt="RP" />{p.rating.toLocaleString("en-US")}</b>
    </li>
  );
  return (
    <TableScene className="board-screen">
      <div className="lb">
        <h1>Command Leaderboard</h1>
        <ol>
          {rows === null && <li className="empty">Loading…</li>}
          {rows?.length === 0 && <li className="empty">{failed || !boardAvailable() ? "Loading rankings… please check back in a moment." : "No ranked players yet. Win a Ranked match to take the first place."}</li>}
          {rows?.map((p, i) => <Row key={p.id} p={p} pos={i + 1} />)}
          {rows && me && !mine && position !== null && <><li className="gap">· · ·</li><Row p={me} pos={position} /></>}
        </ol>
        <p className="lb-note">Ranked ratings, recorded on Starknet.</p>
        <Brass kind="alt" onClick={onBack}>Back to Home</Brass>
      </div>
    </TableScene>
  );
}
