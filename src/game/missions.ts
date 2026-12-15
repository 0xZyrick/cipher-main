// Mission metadata — names, objectives and briefs for the briefing folder and HUD.
import type { MissionId, ProfileId } from "./types.ts";

export interface MissionMeta {
  id: MissionId;
  name: string;
  objective: string;
  brief: string;
  profile: ProfileId;
  profileLabel: string;
}

export const MISSIONS: Record<MissionId, MissionMeta> = {
  coastline: {
    id: "coastline",
    name: "Coastline",
    objective: "Capture the enemy HQ",
    brief:
      "Amphibious assault at first light. Find the enemy headquarters before they find yours. Every card counts, and the Spy kills any Marshal or General it strikes first.",
    profile: "garrison",
    profileLabel: "Coastal garrison",
  },
  railyard: {
    id: "railyard",
    name: "Rail yard",
    objective: "Hold the radio tower — first side to 5 Control wins",
    brief:
      "The yard's radio tower feeds every order on this front. End your turn on the tower tile to score Control; the enemy scores the same way. First to 5 owns the yard.",
    profile: "fortress",
    profileLabel: "Fortress garrison",
  },
  enemycommand: {
    id: "enemycommand",
    name: "Enemy command",
    objective: "Wreck 2 of the 3 depots",
    brief:
      "Three enemy Scouts are dug in guarding supply depots and will not move. Wreck any two and the command post starves. Expect an aggressive counterattack.",
    profile: "blitz",
    profileLabel: "Blitz reserve",
  },
  extraction: {
    id: "extraction",
    name: "Extraction",
    objective: "Bring the blue-ringed General to the green line — lose him and you lose",
    brief:
      "A defector General carries the enemy's cipher book. Escort him to the green extraction band across the middle of the field. If he falls, the mission fails with him.",
    profile: "shadow",
    profileLabel: "Shadow network",
  },
  nightstorm: {
    id: "nightstorm",
    name: "Night storm",
    objective: "Capture the enemy HQ — rain slows Scouts 2 rounds in 4",
    brief:
      "The assault continues under storm cover. Rain grounds Scouts two rounds in four — long scouting runs are a gamble. The HQ is still the objective.",
    profile: "garrison",
    profileLabel: "Storm garrison",
  },
};
