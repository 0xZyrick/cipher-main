// The seven Cipher rank insignia (artwork in /assets/rank_<id>.webp).
import { RANKS } from "../rating/elo.ts";

export function Insignia({ rank, size = 64, className }: { rank: (typeof RANKS)[number]["id"]; size?: number; className?: string }) {
  return <img className={className} src={`/assets/rank_${rank}.webp`} width={size} height={size} alt={`${rank} insignia`} draggable={false} style={{ objectFit: "contain" }} />;
}
