import { useState } from "react";
// Normal: five entry doors, one per battleground. Each door is a numbered archway onto its terrain.
import { MISSIONS } from "../../game/missions.ts";
import { Brass, TableScene, terrainImg } from "../components.tsx";
import type { MissionId } from "../../game/types.ts";

const NUMERAL = ["I", "II", "III", "IV", "V", "VI"];

export function NormalSetup({ onPick, onBack, only }: { onPick: (m: MissionId) => void; onBack: () => void; only?: MissionId }) {
  const [sel, setSel] = useState(0);
  return (
    <TableScene className="pick-screen pk">
      <h2 className="pk-title">Choose your battleground</h2>
      <nav className="pk-row" aria-label="Battlegrounds">
        {Object.values(MISSIONS).map((m, i) => (
          <button key={m.id} className={`pk-card${sel === i ? " on" : ""}`} disabled={!!only && m.id !== only} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => onPick(m.id)} aria-label={`${m.name}: enter`}
            style={{ backgroundImage: `linear-gradient(#0000 40%, #05060bf2), url(${terrainImg(m.id)})` }}>
            <span className="pk-num">{NUMERAL[i]}</span>
            <b>{m.name}</b>
            <small>{only && m.id !== only ? "Normal only" : m.objective}</small>
          </button>
        ))}
      </nav>
      <Brass kind="alt" onClick={onBack}>Back</Brass>
    </TableScene>
  );
}
