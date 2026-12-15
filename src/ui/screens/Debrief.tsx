// Debrief: the victory newspaper and the defeat dossier, shared by both modes (D7).
// Stars: primary objective, "No Officers Lost" (D: officers survived), "Under 15 Turns" (D4).
import { useEffect } from "react";
import { battleOutcome } from "../../game/engine.ts";
import { sound } from "../../audio/sound.ts";
import type { BattleState } from "../../game/types.ts";
import { Brass } from "../components.tsx";

export interface DebriefData {
  victory: boolean;
  turns: number;
  officersLost: boolean;
  stars: number;
  intelNote: string;
  captured: number;
  fell: number;
  reason: string;
}

export function computeStars(state: BattleState): { stars: number; officersLost: boolean } {
  const out = battleOutcome(state);
  let stars = out.victory ? 1 : 0;
  if (out.victory && !out.officersLost) stars += 1;
  if (out.victory && out.turns < 15) stars += 1;
  return { stars, officersLost: out.officersLost };
}

export function Debrief({ data, mode, isFinal, onContinue, onRedeploy, onRetreat }: {
  data: DebriefData;
  mode: "normal" | "challenge";
  isFinal?: boolean;
  onContinue: () => void;
  onRedeploy: () => void;
  onRetreat: () => void;
}) {
  const stars = data.victory ? data.stars : 0;
  const headline = data.victory
    ? isFinal ? "THE CAMPAIGN IS WON" : "VICTORY IN THE FIELD"
    : "DISPATCH: FORCE OVERRUN";
  const sub = data.victory
    ? `Objective secured in ${data.turns} turns. ${data.captured} enemy cards taken, ${data.fell} of ours fell.`
    : `The line broke after ${data.turns} turns. ${data.fell} of our cards fell, ${data.captured} enemy taken. ${data.reason}.`;

  // the paper lands, the headline is stamped, then each earned medal is stamped in turn
  useEffect(() => {
    const times = [560, 900, ...Array.from({ length: stars }, (_, i) => 1150 + i * 220)];
    const ids = times.map((t) => window.setTimeout(() => sound.play("stamp"), t));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [stars]);

  return (
    <div id="debrief-screen">
      <div className={`paper-debrief ${data.victory ? "victory" : "defeat"}`}>
        <div className="copy">
          <div className={`headline ${data.victory ? "win" : ""}`}>{headline}</div>
          <div className="stat-lines">{sub}</div>
          {!data.victory && (
            <div className="intel"><b>Intel:</b> {data.intelNote}</div>
          )}
        </div>
        <div className="star-row" aria-label={`${stars} of 3 stars`}>
          {[0, 1, 2].map((i) => (
            <img key={i} className={i < stars ? "star" : "star off"} style={{ animationDelay: `${1.15 + i * 0.22}s` }} src="/assets/medal_gold.webp" alt={i < stars ? "star earned" : "no star"} />
          ))}
        </div>
      </div>
      <div className="debrief-actions">
        {data.victory ? (
          <Brass kind="big" onClick={onContinue}>{isFinal ? "New campaign" : mode === "normal" ? "Play again" : "Continue"}</Brass>
        ) : (
          <>
            <Brass kind="big" onClick={onRedeploy}>Re-Deploy Forces</Brass>
            <Brass onClick={onRetreat}>{mode === "normal" ? "Back to Home" : "Retreat to Map"}</Brass>
          </>
        )}
      </div>
    </div>
  );
}
