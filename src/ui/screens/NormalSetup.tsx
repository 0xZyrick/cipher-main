import { useState } from "react";
// Normal and Ranked: five entry doors, one per battleground. Each door is a numbered archway onto its terrain.
import { MISSIONS } from "../../game/missions.ts";
import { Brass, TableScene, terrainImg } from "../components.tsx";
import type { MissionId } from "../../game/types.ts";

const NUMERAL = ["I", "II", "III", "IV", "V", "VI"];

export function NormalSetup({ onPick, onBack, mode = "normal" }: {
  onPick: (m: MissionId) => void;
  onBack: () => void;
  /** Ranked moves the rating. Every battleground is open in both modes; the door says what is at stake. */
  mode?: "normal" | "ranked";
}) {
  const [sel, setSel] = useState(0);
  const ranked = mode === "ranked";
  return (
    <TableScene className="pick-screen pk">
      <h2 className="pk-title">{ranked ? "Ranked: choose your battleground" : "Choose your battleground"}</h2>
      <p className="pk-sub">{ranked ? "Every battleground moves your rating. Win it clean for stars and XP." : "Five battlegrounds, all open. Pick one and deploy."}</p>
      <nav className="pk-row" aria-label="Battlegrounds">
        {Object.values(MISSIONS).map((m, i) => (
          <button key={m.id} className={`pk-card${sel === i ? " on" : ""}`} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => onPick(m.id)} aria-label={`${m.name}: enter`}
            style={{ backgroundImage: `linear-gradient(#0000 40%, #05060bf2), url(${terrainImg(m.id)})` }}>
            <span className="pk-num">{NUMERAL[i]}</span>
            <b>{m.name}</b>
            <small>{ranked ? "Ranked · " : ""}{m.objective}</small>
          </button>
        ))}
      </nav>
      <Brass kind="alt" onClick={onBack}>Back</Brass>
    </TableScene>
  );
}
