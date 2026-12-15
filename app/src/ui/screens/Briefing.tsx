// Briefing folder: objective, intel, enemy profile, your force — then deploy.
import { MISSIONS } from "../../game/missions.ts";
import { upgradeMeta } from "../../campaign/upgrades.ts";
import { Brass, Chip, Sheet } from "../components.tsx";
import type { RosterUnit, UpgradeId } from "../../game/types.ts";

export function Briefing({ mission, profileLabel, roster, ups, onDeploy, onBack, tutorial }: {
  mission: keyof typeof MISSIONS;
  profileLabel: string;
  roster: RosterUnit[];
  ups: UpgradeId[];
  onDeploy: () => void;
  onBack: () => void;
  tutorial?: boolean;
}) {
  const m = MISSIONS[mission];
  return (
    <div className="screen wide" id="briefing-screen" style={{ display: "block" }}>
      <div className="folder-head">
        <h1>{m.name}</h1>
        <span className="stamp-tag">{tutorial ? "TUTORIAL" : "FIELD ORDERS"}</span>
      </div>
      <Sheet style={{ width: "100%" }}>
        <h3>Objective</h3>
        <p>{m.objective}</p>
        <h3>Situation</h3>
        <p>{m.brief}</p>
        <h3>Enemy</h3>
        <div className="enemy-row">
          <img className="dossier-photo" src={`/assets/profile_${m.profile}.webp`} alt="Enemy commander dossier photo" />
          <p>{profileLabel} — acts only on what it has actually seen.</p>
        </div>
      </Sheet>
      <Sheet style={{ width: "100%" }}>
        <h3>Your force</h3>
        <div className="roster-line">
          {roster.length === 0 && <span className="roster-chip">Fresh army — 16 cards</span>}
          {roster.map((u, i) => <Chip key={i} k={u.k} label={u.t} />)}
        </div>
        {ups.length > 0 && (
          <p style={{ marginTop: 8, fontSize: 12.5 }}>Upgrades: {ups.map((u) => upgradeMeta(u).name).join(", ")}</p>
        )}
      </Sheet>
      <div style={{ display: "flex", gap: 14 }}>
        <Brass kind="big" onClick={onDeploy}>To the line — Deploy</Brass>
        <Brass onClick={onBack}>Back</Brass>
      </div>
    </div>
  );
}
