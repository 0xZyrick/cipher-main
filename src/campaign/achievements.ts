// Achievements: a permanent, local record of milestones. The first marks the first match played, win or lose,
// so a new player leaves their first battle with something. The rest are spaced out on purpose: streaks, career
// totals and season wins, each one its own moment. At most one is celebrated per battle; the others wait their turn.
export const ACH_SEASON = "S01";

/** XP every collectible grants the moment it is earned, folded into the commander career. */
export const ACH_XP = 150;

export interface AchievementRecord {
  /** Ids earned, in the order they were earned. */
  earned: string[];
  /** Earned but not yet celebrated: one is shown after each battle, oldest first. */
  pending: string[];
  matches: number;
  wins: number;
  /** Consecutive wins, counted from the most recent battle backwards. */
  streak: number;
  bestStreak: number;
  /** Wins with no officer lost and in under 15 turns. */
  perfect: number;
  /** Wins in under 10 turns. */
  blitz: number;
  /** Ranked wins this season. */
  rankedWins: number;
}

export interface Achievement {
  id: string;
  /** The small pill above the art, e.g. "FIRST MATCH COMPLETE". */
  kicker: string;
  /** The gold title. */
  name: string;
  /** One line under the title. */
  line: string;
  /** How it is earned, for the profile. */
  how: string;
}

/** In celebration order: the first match comes before anything won in it. */
export const ACHIEVEMENTS: Achievement[] = [
  { id: "first_deployment", kicker: "FIRST MATCH COMPLETE", name: "FIRST DEPLOYMENT", line: "Your first match. Your first mark.", how: "Complete your first match." },
  { id: "first_victory", kicker: "FIRST VICTORY", name: "FIRST SALUTE", line: "The field is yours, once.", how: "Win your first battle." },
  { id: "streak_3", kicker: "WIN STREAK ×3", name: "MOMENTUM", line: "Three battles. Three flags.", how: "Win 3 battles in a row." },
  { id: "season_opener", kicker: `${ACH_SEASON} · RANKED`, name: "SEASON OPENER", line: "Your name goes on the ladder.", how: "Win your first ranked match of the season." },
  { id: "lightning_war", kicker: "SWIFT VICTORY", name: "LIGHTNING WAR", line: "Over before the ink dries.", how: "Win a battle in under 10 turns." },
  { id: "streak_5", kicker: "WIN STREAK ×5", name: "ROLLING FRONT", line: "Nobody has held you yet.", how: "Win 5 battles in a row." },
  { id: "clean_sweep", kicker: "PERFECT BATTLE", name: "CLEAN SWEEP", line: "Not an officer lost, not a turn wasted.", how: "Win with no officer lost and in under 15 turns." },
  { id: "wins_10", kicker: "10 VICTORIES", name: "DECORATED", line: "Ten fields behind you.", how: "Win 10 battles." },
  { id: "matches_25", kicker: "25 MATCHES", name: "CAREER SOLDIER", line: "The table knows your name.", how: "Complete 25 matches." },
  { id: "streak_10", kicker: "WIN STREAK ×10", name: "UNBROKEN", line: "Ten straight. The line holds.", how: "Win 10 battles in a row." },
  { id: "season_10", kicker: `${ACH_SEASON} · RANKED`, name: "SEASON VETERAN", line: "A ranked fighter through and through.", how: "Win 10 ranked matches in a season." },
  { id: "wins_25", kicker: "25 VICTORIES", name: "VETERAN COMMANDER", line: "A quarter hundred victories.", how: "Win 25 battles." },
  { id: "matches_50", kicker: "50 MATCHES", name: "OLD GUARD", line: "Fifty times onto the field.", how: "Complete 50 matches." },
  { id: "wins_50", kicker: "50 VICTORIES", name: "WAR HERO", line: "The stories start here.", how: "Win 50 battles." },
  { id: "matches_100", kicker: "100 MATCHES", name: "IRON DUTY", line: "One hundred battles stood.", how: "Complete 100 matches." },
  { id: "wins_100", kicker: "100 VICTORIES", name: "LIVING LEGEND", line: "A hundred fields taken.", how: "Win 100 battles." },
];

export const achievementById = (id: string): Achievement | undefined => ACHIEVEMENTS.find((a) => a.id === id);
export const freshAchievements = (): AchievementRecord => ({ earned: [], pending: [], matches: 0, wins: 0, streak: 0, bestStreak: 0, perfect: 0, blitz: 0, rankedWins: 0 });
/** A save written before achievements existed has no record, or one missing later fields. */
export const achievementsOf = (r?: Partial<AchievementRecord> | null): AchievementRecord => ({ ...freshAchievements(), ...(r ?? {}) });

/**
 * The record for a player who battled before achievements existed: their battles are counted, and everything
 * they already earned is on the profile from the start, without a celebration for each.
 */
/** The collectibles that have their chip art. The rest stay locked until their art exists. */
export const ACH_ART = new Set(["first_deployment", "first_victory"]);

export function seededAchievements(won: number, lost: number): AchievementRecord {
  const r = { ...freshAchievements(), matches: won + lost, wins: won, bestStreak: 0, streak: 0 };
  return { ...r, earned: earnedIds(r).filter((id) => ACH_ART.has(id)) };
}

export interface BattleMark {
  victory: boolean;
  /** A ranked match. Only ranked wins count towards the season. */
  ranked: boolean;
  /** No officer lost in the battle. */
  clean: boolean;
  turns: number;
}

/** Every achievement whose threshold the record meets. */
function earnedIds(r: AchievementRecord): string[] {
  const met: [string, boolean][] = [
    ["first_deployment", r.matches >= 1],
    ["first_victory", r.wins >= 1],
    ["streak_3", r.streak >= 3],
    ["streak_5", r.streak >= 5],
    ["streak_10", r.streak >= 10],
    ["season_opener", r.rankedWins >= 1],
    ["season_10", r.rankedWins >= 10],
    ["clean_sweep", r.perfect >= 1],
    ["lightning_war", r.blitz >= 1],
    ["wins_10", r.wins >= 10],
    ["wins_25", r.wins >= 25],
    ["wins_50", r.wins >= 50],
    ["wins_100", r.wins >= 100],
    ["matches_25", r.matches >= 25],
    ["matches_50", r.matches >= 50],
    ["matches_100", r.matches >= 100],
  ];
  return ACHIEVEMENTS.map((a) => a.id).filter((id) => met.find(([m]) => m === id)?.[1]);
}

/**
 * Folds one finished battle into the record. `fresh` lists the achievements this battle earned, in celebration
 * order. `celebrated` is the one to show after this battle: the oldest waiting, or else the first fresh one.
 * A battle that earns nothing new still shows the next one waiting.
 */
export function applyBattle(prev: AchievementRecord | undefined, m: BattleMark): { record: AchievementRecord; fresh: Achievement[]; celebrated: Achievement | null } {
  const r = achievementsOf(prev);
  r.matches += 1;
  r.streak = m.victory ? r.streak + 1 : 0;
  r.bestStreak = Math.max(r.bestStreak, r.streak);
  if (m.victory) {
    r.wins += 1;
    if (m.clean && m.turns < 15) r.perfect += 1;
    if (m.turns < 10) r.blitz += 1;
    if (m.ranked) r.rankedWins += 1;
  }
  const known = new Set([...r.earned, ...r.pending]);
  // only collectibles with their chip art can be earned; the rest stay locked until their art exists
  const fresh = earnedIds(r).filter((id) => !known.has(id)).map((id) => achievementById(id)!).filter((a) => ACH_ART.has(a.id));
  const queue = [...r.pending, ...fresh.map((a) => a.id)];
  const celebrated = queue.length ? achievementById(queue.shift()!) ?? null : null;
  return { record: { ...r, earned: [...r.earned, ...fresh.map((a) => a.id)], pending: queue }, fresh, celebrated };
}

/** The first-match medal: the one achievement that is shown on the home screen until the next one is earned. */
export const lastEarned = (r: AchievementRecord): Achievement | null => {
  for (let i = r.earned.length - 1; i >= 0; i--) { const a = achievementById(r.earned[i]!); if (a) return a; }
  return null;
};

/** The artwork for a collectible: one shared chip set for both worlds. */
export const achievementArt = (a: Achievement, _skin?: "army" | "animals"): string =>
  `/assets/ach/${a.id}.webp`;
