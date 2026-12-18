// The rank ladder, drawn after the reference screen: your shield large in the centre, the neighbouring ranks
// smaller and out of focus either side, then the rank name with its numeral and the thin bar to the next one.
import { RANKS, rankIndex, type MilRank } from "../rating/elo.ts";
import { Insignia } from "./insignia.tsx";

/** Rank numbers as Roman numerals, as on the reference. */
const NUMERAL = ["I", "II", "III", "IV", "V", "VI", "VII"];

export function RankStrip({ rating, season, mini = false }: {
  /** The player's rating; null for a guest, who has not been rated yet. */
  rating: number | null;
  season?: string;
  /** The home screen's side card: the same ladder at a smaller size. */
  mini?: boolean;
}) {
  const i = rating === null ? 0 : rankIndex(rating);
  const rank: MilRank = RANKS[i]!;
  const next: MilRank | null = RANKS[i + 1] ?? null;
  // a guest has no rating: the bar stays empty and says so
  const into = rating === null ? 0 : rating - rank.min;
  const span = next ? next.min - rank.min : 1;
  const pct = rating === null ? 0 : next ? Math.min(100, Math.round((into / span) * 100)) : 100;
  const slots = [-2, -1, 0, 1, 2];
  return (
    <div className={`rank-strip${mini ? " mini" : ""}${rating === null ? " unrated" : ""}`}>
      {season && <span className="rs-season">Season {season}</span>}
      <div className="rs-row" aria-hidden="true">
        {slots.map((k) => {
          const r = RANKS[i + k];
          if (!r) return <span className="rs-slot empty" key={k} />;
          const near = Math.abs(k) === 1;
          return (
            <span className={`rs-slot ${k === 0 ? "now" : near ? "near" : "far"}${k < 0 ? " left" : " right"}`} key={k}>
              <Insignia rank={r.id} size={k === 0 ? 180 : near ? 104 : 84} className="rs-shield" />
              {k !== 0 && <span className="rs-num">{NUMERAL[i + k]}</span>}
            </span>
          );
        })}
      </div>
      <h3 className="rs-name">{rating === null ? "Unranked" : rank.name}<sup>{NUMERAL[i]}</sup></h3>
      <div className="rs-bar" role="img" aria-label={rating === null ? "No rating yet" : next ? `${rating} of ${next.min} rating points to ${next.name}` : "Top rank reached"}>
        <Insignia rank={rank.id} size={22} className="rs-ico now" />
        <span className="rs-track"><i style={{ width: `${pct}%` }} /></span>
        {next ? (
          <>
            <Insignia rank={next.id} size={40} className="rs-ico next" />
            <span className="rs-num">{NUMERAL[i + 1]}</span>
          </>
        ) : <span className="rs-num top">MAX</span>}
      </div>
      <p className="rs-pts">
        {rating === null
          ? "Play ranked to earn your first rank."
          : next
            ? <><b>{rating.toLocaleString("en-US")}</b> / {next.min.toLocaleString("en-US")} rating points</>
            : <><b>{rating.toLocaleString("en-US")}</b> rating points · top rank</>}
      </p>
    </div>
  );
}
