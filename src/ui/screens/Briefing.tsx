// Briefing folder: objective, intel, enemy profile, your force — then deploy.
import { MISSIONS } from "../../game/missions.ts";
import { upgradeMeta } from "../../campaign/upgrades.ts";
import { Brass, Chip, Sheet, terrainImg } from "../components.tsx";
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
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      <div className="terrain-banner" style={{ backgroundImage: `url(${terrainImg(mission)})` }} role="img" aria-label={m.name} />
      <div className="folder-head">
        <h1>{m.name}</h1>
        <span className="stamp-tag">{tutorial ? "TUTORIAL" : "FIELD ORDERS"}</span>
      </div>
      <Sheet style={{ width: "100%" }}>
        <h3>Objective</h3>
        <p>{m.objective}</p>
        <h3>Enemy</h3>
        <p>{profileLabel}</p>
      </Sheet>
      <Sheet style={{ width: "100%" }}>
        <h3>Your force</h3>
        <div className="roster-line">
          {roster.length === 0 && <span className="roster-chip">16 cards</span>}
          {roster.map((u, i) => <Chip key={i} k={u.k} label={u.t} />)}
        </div>
        {ups.length > 0 && (
          <p style={{ marginTop: 8, fontSize: 12.5 }}>Upgrades: {ups.map((u) => upgradeMeta(u).name).join(", ")}</p>
        )}
      </Sheet>
      <div style={{ display: "flex", gap: 14 }}>
        <Brass kind="big" onClick={onDeploy}>Deploy</Brass>
        <Brass onClick={onBack}>Back</Brass>
      </div>
    </div>
  );
}
