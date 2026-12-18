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

/** The contract numbers missions in this order (COASTLINE 0, RAILYARD 1, ENEMYCOMMAND 2, EXTRACTION 3, NIGHTSTORM 4). */
export const MISSION_ORDER: MissionId[] = ["coastline", "railyard", "enemycommand", "extraction", "nightstorm"];
export const missionByNum = (n: number): MissionId => MISSION_ORDER[n] ?? "coastline";

/** The three star tasks, in the order the report lists them. */
export const STAR_TASKS: { id: "objective" | "officers" | "turns"; label: string; how: string }[] = [
  { id: "objective", label: "Objective secured", how: "Win the battle." },
  { id: "officers", label: "No officers lost", how: "Lose no Marshal or General." },
  { id: "turns", label: "Under 15 turns", how: "Finish in fewer than 15 turns." },
];

/** One short line for the battle chip: the task without the explanation. */
export const SHORT_TASK: Record<MissionId, string> = {
  coastline: "Capture the enemy HQ",
  railyard: "Hold the radio tower",
  enemycommand: "Wreck 2 of the 3 depots",
  extraction: "Escort the General to the green line",
  nightstorm: "Capture the enemy HQ",
};

/** How a mission is won and lost, for the objective card in battle. */
export const MISSION_RULES: Record<MissionId, { win: string; lose: string }> = {
  coastline: { win: "Capture the enemy HQ, or destroy every card that can move.", lose: "Your HQ is captured, or you have no card left that can move." },
  railyard: { win: `End your turn holding more of the 2×2 radio tower than the enemy: that scores 1 Control. First to 5 Control wins.`, lose: "The enemy reaches 5 Control first, or your HQ falls." },
  enemycommand: { win: "Wreck 2 of the 3 enemy depots.", lose: "Your HQ is captured before a second depot falls." },
  extraction: { win: "Bring your blue-ringed General to the green band across the middle of the field.", lose: "The General falls, or your HQ is captured." },
  nightstorm: { win: "Capture the enemy HQ. Rain grounds every Scout for two rounds in four.", lose: "Your HQ is captured, or you have no card left that can move." },
};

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
