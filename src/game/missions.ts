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

/** Campaign turn limits. Ranked and skirmish games have none. */
export const TURN_LIMITS: Partial<Record<MissionId, number>> = { coastline: 25, enemycommand: 30, extraction: 20 };

export const COMMANDERS: Record<ProfileId, { name: string; open: string; hurt: string; gloat: string }> = {
  garrison: { name: "Capt. Harrow", open: "This beach is mine. Come and take it.", hurt: "You will pay for that officer.", gloat: "One less officer to worry about." },
  fortress: { name: "Col. Voss", open: "Walk up to my walls. Please.", hurt: "A crack. Nothing more.", gloat: "Stone beats ambition." },
  blitz: { name: "Maj. Kestrel", open: "Keep up, if you can.", hurt: "Fine. Faster, then.", gloat: "Too slow!" },
  shadow: { name: "Agent Wraith", open: "You do not know what you are looking at.", hurt: "So you saw that one.", gloat: "I knew where he stood." },
};

export const MISSIONS: Record<MissionId, MissionMeta> = {
  coastline: {
    id: "coastline",
    name: "Coastline",
    objective: "Capture the enemy HQ",
    brief:
      "Amphibious assault at first light. Find the enemy headquarters before they find yours. Every card counts, and the Spy kills any Marshal or General it strikes first.",
    profile: "garrison",
    profileLabel: "Captain Harrow, coastal garrison",
  },
  railyard: {
    id: "railyard",
    name: "Rail yard",
    objective: "Hold the radio tower — first side to 5 Control wins",
    brief:
      "The yard's radio tower feeds every order on this front. End your turn on the tower tile to score Control; the enemy scores the same way. First to 5 owns the yard.",
    profile: "fortress",
    profileLabel: "Colonel Voss, fortress garrison",
  },
  enemycommand: {
    id: "enemycommand",
    name: "Enemy command",
    objective: "Wreck 2 of the 3 depots",
    brief:
      "Three enemy Scouts are dug in guarding supply depots and will not move. Wreck any two and the command post starves. Expect an aggressive counterattack.",
    profile: "blitz",
    profileLabel: "Major Kestrel, blitz reserve",
  },
  extraction: {
    id: "extraction",
    name: "Extraction",
    objective: "Bring the blue-ringed General to the green line — lose him and you lose",
    brief:
      "A defector General carries the enemy's cipher book. Escort him to the green extraction band across the middle of the field. If he falls, the mission fails with him.",
    profile: "shadow",
    profileLabel: "Agent Wraith, shadow network",
  },
  nightstorm: {
    id: "nightstorm",
    name: "Night storm",
    objective: "Capture the enemy HQ — rain slows Scouts 2 rounds in 4",
    brief:
      "The assault continues under storm cover. Rain grounds Scouts two rounds in four — long scouting runs are a gamble. The HQ is still the objective.",
    profile: "garrison",
    profileLabel: "Captain Harrow, storm garrison",
  },
};
