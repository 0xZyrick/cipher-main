// Persistence adapter — local guest save now; social login and wallet plug into
// the same interface later (D10). Everything survives reload via localStorage.
import type { RosterUnit, UpgradeId } from "../game/types.ts";
import type { AchievementRecord } from "./achievements.ts";

export interface CampaignSave {
  pos: string | null;
  done: string[];
  ups: UpgradeId[];
  roster: RosterUnit[];
  stars: Record<string, number>;
  nodeStartSnapshot: RosterUnit[] | null;
  seed: number;
  routeHistory: string[];
  reconPending: boolean; // Recon Post perk chosen: peek 4 cards in the next battle
  clearPending: boolean; // Recon Post perk chosen: clear a hazard in the next battle
}

export interface SaveData {
  version: 2; // 2: the 8x6 rules; older rosters do not fit
  profile: { name: string; guest: boolean; wallet: string | null; signedIn: boolean };
  settings: { sfx: boolean; music: boolean; /** Clash and move animations. Absent on older saves, which count as on. */ anim?: boolean };
  campaign: CampaignSave | null;
  stats: { battlesWon: number; battlesLost: number };
  /** Commander career XP; absent on older saves. */
  career?: { xp: number };
  /** Achievements: the first-match medal and the milestones after it. Absent on older saves. */
  achievements?: AchievementRecord;
}

const KEY = "cfc_save_v2";

export function freshSave(): SaveData {
  return {
    version: 2,
    profile: { name: "", guest: true, wallet: null, signedIn: false },
    settings: { sfx: true, music: true, anim: true },
    campaign: null,
    stats: { battlesWon: 0, battlesLost: 0 },
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshSave();
    const data = JSON.parse(raw) as SaveData;
    if (data.version !== 2) return freshSave();
    return data;
  } catch {
    return freshSave();
  }
}

export function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // storage unavailable (private mode): play on without persistence
  }
}

export function wipeSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
