// Normal setup: pick a standalone mission and deploy.
import { MISSIONS } from "../../game/missions.ts";
import { Brass, Sheet } from "../components.tsx";
import type { MissionId } from "../../game/types.ts";

export function NormalSetup({ onPick, onBack }: { onPick: (m: MissionId) => void; onBack: () => void }) {
  return (
    <div className="screen wide" style={{ flexDirection: "column", justifyContent: "center", display: "flex", gap: 18 }}>
      <h1 style={{ font: "400 clamp(24px,4vw,34px) var(--disp)", textAlign: "center" }}>Choose a battle</h1>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14, width: "min(1100px, 94vw)" }}>
        {Object.values(MISSIONS).map((m) => (
          <Sheet key={m.id}>
            <h3>{m.name}</h3>
            <p>{m.objective}</p>
            <p style={{ fontSize: 12, opacity: 0.8 }}>Enemy: {m.profileLabel}</p>
            <div style={{ marginTop: 8 }}>
              <Brass kind="alt" onClick={() => onPick(m.id)}>Deploy</Brass>
            </div>
          </Sheet>
        ))}
      </div>
      <Brass kind="alt" onClick={onBack}>Back to Home</Brass>
    </div>
  );
}
