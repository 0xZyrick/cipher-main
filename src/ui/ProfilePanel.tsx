// Cipher Command Profile: a dossier in two columns. Identity and career on the left, the rank ladder and the
// record on the right, then every achievement medal: the first-match medal first, the rest in order earned.
import { useEffect, useState } from "react";
import { Brass } from "./components.tsx";
import { Modal } from "./hud.tsx";
import { RankStrip } from "./RankStrip.tsx";
import { AchievementTile } from "./Collectible.tsx";
import { ACHIEVEMENTS, achievementsOf } from "../campaign/achievements.ts";
import { CURRENT_SEASON } from "../rating/elo.ts";
import { fetchProfile, type MatchRecord, type PlayerRating } from "../rating/store.ts";

export function ProfilePanel({ player, portrait, name, record, career, achievements, guest, onSignIn, onClose }: {
  /** The on-chain rating. Null for a guest, who has none. */
  player: PlayerRating | null;
  portrait: string;
  name: string;
  record: { won: number; lost: number };
  career: { level: number; title: string };
  achievements: ReturnType<typeof achievementsOf>;
  skin: "army" | "animals";
  /** A guest: the profile lives only on this device until they sign in. */
  guest?: boolean;
  onSignIn?: () => void;
  onClose: () => void;
}) {
  const [hist, setHist] = useState<MatchRecord[]>([]);
  const id = player?.id ?? "";
  const rating = player?.rating ?? 0;
  useEffect(() => {
    if (!player) { setHist([]); return; }
    let dead = false;
    void fetchProfile(player.id, player.name).then((p) => { if (!dead) setHist(p.history); }).catch((e) => console.error("Could not load match history", e));
    return () => { dead = true; };
  }, [player, id, rating]);
  const earned = achievements.earned;
  const won = record.won, lost = record.lost;
  const played = won + lost;
  return (
    <Modal title="Cipher Command Profile" onClose={onClose} wide>
      <div className="prof">
        <div className="prof-id">
          <span className="prof-art" style={{ backgroundImage: `url(${portrait})` }} />
          <b className="prof-name">{name}</b>
          <small className="prof-tag">Commander</small>
          <span className="prof-career">Level {career.level} · {career.title}</span>
        </div>
        <div className="prof-main">
          <RankStrip rating={player ? player.rating : null} season={CURRENT_SEASON.slice(1)} />
          <div className="prof-rec">
            <span><b>{player ? player.wins : won}</b> Wins</span>
            <span><b>{player ? player.losses : lost}</b> Losses</span>
            {player && <span><b>{player.draws}</b> Draws</span>}
          </div>
          <small className="prof-rate">
            {player
              ? (player.wins + player.losses ? `${player.wins + player.losses} ranked matches · ${Math.round((100 * player.wins) / (player.wins + player.losses))}% won` : "No ranked matches yet")
              : played ? `${played} matches · ${Math.round((100 * won) / played)}% won` : "No matches yet. Your first one earns a medal."}
          </small>
        </div>
      </div>
      {player && (
        <ul className="prof-hist" aria-label="Ranked match history">
          {hist.length === 0 && <li className="none">No ranked matches yet.</li>}
          {hist.map((m) => (
            <li key={m.id}><span>vs {m.opponentName}</span><span className={m.result}>{m.result}</span><b className={m.delta >= 0 ? "up" : "down"}>{m.delta >= 0 ? "+" : ""}{m.delta}</b></li>
          ))}
        </ul>
      )}
      <section className="prof-ach" aria-label="Collectible rank">
        <h3>Collection <span>{earned.length} / {ACHIEVEMENTS.length}</span></h3>
        <p className="prof-ach-note">Every collectible grants +150 XP toward your rank.</p>
        {achievements.pending.length > 0 && <p className="prof-queue">{achievements.pending.length} more {achievements.pending.length === 1 ? "earns" : "earn"} a moment after your next {achievements.pending.length === 1 ? "battle" : "battles"}.</p>}
        <ul className="ach-grid">
          {ACHIEVEMENTS.map((a) => <AchievementTile key={a.id} a={a} earned={earned.includes(a.id)} />)}
        </ul>
      </section>
      {guest && onSignIn && (
        <div className="prof-sign">
          <p>This profile lives only on this device. Sign in to keep your rank, matches and medals on every device.</p>
          <Brass onClick={onSignIn}>Sign in</Brass>
        </div>
      )}
      <div className="cmd-actions"><Brass kind="alt" onClick={onClose}>Close</Brass></div>
    </Modal>
  );
}
