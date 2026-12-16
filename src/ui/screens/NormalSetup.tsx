// Normal: five entry doors, one per battleground. Each door is a numbered archway onto its terrain.
import { MISSIONS } from "../../game/missions.ts";
import { Brass, TableScene, terrainImg } from "../components.tsx";
import type { MissionId } from "../../game/types.ts";

const NUMERAL = ["I", "II", "III", "IV", "V", "VI"];

export function NormalSetup({ onPick, onBack, only }: { onPick: (m: MissionId) => void; onBack: () => void; only?: MissionId }) {
  return (
    <TableScene className="pick-screen">
      <nav className="doors" aria-label="Battlegrounds">
        {Object.values(MISSIONS).map((m, i) => (
          <button key={m.id} className="door" disabled={!!only && m.id !== only} onClick={() => onPick(m.id)} aria-label={`${m.name}: enter`}>
            <span className="door-num">{NUMERAL[i]}</span>
            <span className="door-arch">
              <span className="door-art" style={{ backgroundImage: `url(${terrainImg(m.id)})` }} />
            </span>
            <span className="door-plate">{m.name}</span>
            <span className="door-step">{only && m.id !== only ? "Normal only" : "Enter"}</span>
          </button>
        ))}
      </nav>
      <Brass kind="alt" onClick={onBack}>Back</Brass>
    </TableScene>
  );
}
