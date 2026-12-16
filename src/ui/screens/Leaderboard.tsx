// Command leaderboard: everyone ordered by the one rating. Your own position is always shown.
import { useEffect, useState } from "react";
import { Brass, TableScene } from "../components.tsx";
import { Insignia } from "../insignia.tsx";
import { CURRENT_SEASON, SEASON_LABEL, rankFor } from "../../rating/elo.ts";
import { ratings, type BoardScope, type PlayerRating } from "../../rating/store.ts";

export function Leaderboard({ me, onBack }: { me: PlayerRating | null; onBack: () => void }) {
  const [scope, setScope] = useState<BoardScope>("global");
  const [rows, setRows] = useState<PlayerRating[] | null>(null);
  const [above, setAbove] = useState<number | null>(null);
  const [kind, setKind] = useState<"local" | "firestore">("local");
  useEffect(() => {
    let dead = false;
    setRows(null);
    void (async () => {
      const b = await ratings();
      const top = await b.top(scope, 50, CURRENT_SEASON);
      const ahead = me ? await b.countAbove(me.rating, scope, CURRENT_SEASON) : null;
      if (!dead) { setRows(top); setAbove(ahead); setKind(b.kind); }
    })();
    return () => { dead = true; };
  }, [scope, me?.rating]);
  const mine = rows?.some((r) => r.id === me?.id);
  const Row = ({ p, pos }: { p: PlayerRating; pos: number }) => (
    <li className={p.id === me?.id ? "you" : ""}>
      <b className="pos">{String(pos).padStart(2, "0")}</b>
      <Insignia rank={rankFor(p.rating).id} size={38} />
      <span className="who"><b>{p.id === me?.id ? "You" : p.name}</b><small>{rankFor(p.rating).name}</small></span>
      <b className="rt">{p.rating.toLocaleString("en-US")}</b>
    </li>
  );
  return (
    <TableScene className="board-screen">
      <div className="lb">
        <h1>Command Leaderboard</h1>
        <div className="lb-tabs">
          <button className={scope === "global" ? "on" : ""} onClick={() => setScope("global")}>All time</button>
          <button className={scope === "season" ? "on" : ""} onClick={() => setScope("season")}>{SEASON_LABEL}</button>
        </div>
        <ol>
          {rows === null && <li className="empty">Loading…</li>}
          {rows?.length === 0 && <li className="empty">No ranked players yet. Win a Ranked match to take the first place.</li>}
          {rows?.map((p, i) => <Row key={p.id} p={p} pos={i + 1} />)}
          {rows && me && !mine && above !== null && <><li className="gap">· · ·</li><Row p={me} pos={above + 1} /></>}
        </ol>
        <p className="lb-note">{kind === "local" ? "This board shows players on this device. Turn on the shared leaderboard to rank against everyone." : "Live standings. Previous seasons stay on record."}</p>
        <Brass kind="alt" onClick={onBack}>Back to Home</Brass>
      </div>
    </TableScene>
  );
}
