// Cipher Command Profile: opened from the home badge (there is no profile screen).
import { useEffect, useState } from "react";
import { Brass } from "./components.tsx";
import { Modal } from "./hud.tsx";
import { Insignia } from "./insignia.tsx";
import { rankProgress } from "../rating/elo.ts";
import { fetchProfile, type MatchRecord, type PlayerRating } from "../rating/store.ts";

export function ProfilePanel({ player, portrait, onClose }: { player: PlayerRating; portrait: string; onClose: () => void }) {
  const [hist, setHist] = useState<MatchRecord[]>([]);
  useEffect(() => { void fetchProfile(player.id, player.name).then((p) => setHist(p.history)).catch((e) => console.error("Could not load match history", e)); }, [player.id, player.rating]);
  const p = rankProgress(player.rating);
  return (
    <Modal title="Cipher Command Profile" onClose={onClose}>
      <div className="prof">
        <span className="prof-art" style={{ backgroundImage: `url(${portrait})` }} />
        <Insignia rank={p.rank.id} size={96} />
        <h3>{p.rank.name}</h3>
        <b className="prof-rating">{player.rating.toLocaleString("en-US")}</b>
        <small>Competitive rating</small>
        {p.next ? (
          <div className="prof-prog">
            <div className="bar"><i style={{ width: `${Math.round(p.fraction * 100)}%` }} /></div>
            <div className="row"><span>{p.rank.min.toLocaleString("en-US")} {p.rank.name}</span><span>Progress to {p.next.name}: {p.into} / {p.span}</span><span>{p.next.min.toLocaleString("en-US")} {p.next.name}</span></div>
          </div>
        ) : <small>Highest rank reached</small>}
        <div className="prof-rec"><span><b>{player.wins}</b> Wins</span><span><b>{player.losses}</b> Losses</span><span><b>{player.draws}</b> Draws</span></div>
        <small>{player.wins + player.losses} ranked games · {player.wins + player.losses ? `${Math.round((100 * player.wins) / (player.wins + player.losses))}% won, ${Math.round((100 * player.losses) / (player.wins + player.losses))}% lost` : "no win rate yet"}</small>
        <ul className="prof-hist">
          {hist.length === 0 && <li className="none">No ranked matches yet.</li>}
          {hist.map((m) => (
            <li key={m.id}><span>vs {m.opponentName}</span><span className={m.result}>{m.result}</span><b className={m.delta >= 0 ? "up" : "down"}>{m.delta >= 0 ? "+" : ""}{m.delta}</b></li>
          ))}
        </ul>
      </div>
      <div className="cmd-actions"><Brass kind="alt" onClick={onClose}>Close</Brass></div>
    </Modal>
  );
}
