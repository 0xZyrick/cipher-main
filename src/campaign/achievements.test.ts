// The pacing of the medals: the first match is rewarded whether it is won or lost, and never more than one is
// celebrated after a battle. The rest wait for the battles after it.
import { ACHIEVEMENTS, achievementById, applyBattle, freshAchievements, lastEarned, seededAchievements, type AchievementRecord, type BattleMark } from "./achievements.ts";
import { safeError, MoveLimitError, DUEL_ERRORS } from "../errors.ts";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  ok  ${name}`);
  } else {
    fail++;
    console.error(`FAIL  ${name}`);
  }
}
const ids = (list: { id: string }[]) => list.map((a) => a.id).join(",");
const loss = (turns = 20): BattleMark => ({ victory: false, ranked: false, clean: false, turns });
const win = (ranked = false, clean = false, turns = 14): BattleMark => ({ victory: true, ranked, clean, turns });

// 1. A lost first match still earns the medal.
const first = applyBattle(undefined, loss());
check("a lost first match earns the first-match medal", ids(first.fresh) === "first_deployment");
check("the lost first match is what is celebrated", first.celebrated?.id === "first_deployment");
check("a lost match is not a win", first.record.matches === 1 && first.record.wins === 0 && first.record.pending.length === 0);

// 2. A first match that wins everything earns five medals, but only one is shown.
const big = applyBattle(undefined, win(true, true, 8));
check("a perfect ranked first win earns five medals", ids(big.fresh) === "first_deployment,first_victory,season_opener,lightning_war,clean_sweep");
check("only the first-match medal is celebrated", big.celebrated?.id === "first_deployment");
check("the other four wait their turn", big.record.pending.join(",") === "first_victory,season_opener,lightning_war,clean_sweep");
check("all five are on the profile", big.record.earned.length === 5);

// 3. The next battles bring the waiting medals out one at a time, even when they earn nothing new.
let r: AchievementRecord = big.record;
const second = applyBattle(r, loss());
check("a battle with nothing new still shows the next waiting medal", second.fresh.length === 0 && second.celebrated?.id === "first_victory" && second.record.pending.length === 3);
r = second.record;
const third = applyBattle(r, win());
check("then the next", third.celebrated?.id === "season_opener" && third.fresh.length === 0);
r = third.record;
r = applyBattle(r, loss()).record;
r = applyBattle(r, loss()).record;
check("the queue runs dry", r.pending.length === 0 && applyBattle(r, loss()).celebrated === null && r.earned.length === 5);

// 4. Streaks count consecutive wins, and a loss breaks them.
let s = freshAchievements();
s = applyBattle(s, win()).record;
s = applyBattle(s, win()).record;
check("two wins earn no streak medal", s.earned.includes("first_victory") && !s.earned.includes("streak_3"));
s = applyBattle(s, loss()).record;
check("a loss breaks the streak", s.streak === 0 && !s.earned.includes("streak_3"));
s = applyBattle(s, win()).record;
s = applyBattle(s, win()).record;
s = applyBattle(s, win()).record;
check("three straight wins earn the streak medal", s.streak === 3 && s.earned.includes("streak_3") && !s.earned.includes("streak_5"));

// 5. A record from before the medals: what was already earned is on the profile, without a celebration each.
const seeded = seededAchievements(30, 10);
check("a veteran's past medals are on the profile at once", ["first_deployment", "first_victory", "wins_10", "wins_25", "matches_25"].every((id) => seeded.earned.includes(id)) && !seeded.earned.includes("streak_3"));
check("none waits to be celebrated", seeded.pending.length === 0);
check("the battles are counted", seeded.matches === 40 && seeded.wins === 30 && seeded.streak === 0);
check("the record survives a save that lacks later fields", applyBattle({ earned: ["first_deployment"], pending: [], matches: 1, wins: 0, streak: 0, bestStreak: 0 } as Partial<AchievementRecord>, loss()).record.perfect === 0);

// 6. The list itself, and the home screen's medal.
check("sixteen medals with unique ids and all their text", ACHIEVEMENTS.length === 16 && new Set(ACHIEVEMENTS.map((a) => a.id)).size === 16 && ACHIEVEMENTS.every((a) => a.kicker && a.name && a.line && a.how));
check("every id resolves", ACHIEVEMENTS.every((a) => achievementById(a.id) === a));
const top: AchievementRecord = { ...freshAchievements(), matches: 100, wins: 60, streak: 10, bestStreak: 10, perfect: 5, blitz: 5, rankedWins: 12 };
check("a long career meets every threshold but the hundredth victory", applyBattle(top, win()).fresh.length === 15);
check("the home screen shows the newest medal", lastEarned({ ...freshAchievements(), earned: ["first_deployment", "first_victory"] })?.id === "first_victory");
check("and nothing before the first medal", lastEarned(freshAchievements()) === null);

// 7. A match stopped at the move limit is a known ending, not an error line.
const limit = new MoveLimitError();
check("the referee's whistle is its own error", limit instanceof Error && limit.name === "MoveLimitError" && limit.message === "The referee stopped this match at the move limit.");
const friendly = (e: unknown): Error => (e instanceof MoveLimitError ? e : new Error(safeError(e), { cause: e }));
check("the whistle is never rewritten into a general error", friendly(limit) === limit);
check("a relay's own line never reaches the screen", !/relay|<html>|sqlite|0x[0-9a-f]/i.test(safeError(new Error("relay answered 502: <html>sqlite error 0x9abcdef0123456789abcdef0123456789</html>"))));
check("a duel's own protocol lines get their fixed sentences", safeError(new Error("Duel is not yours: you are not a participant")) === DUEL_ERRORS.notYours && safeError(new Error("not your turn")) === DUEL_ERRORS.turn && safeError(new Error("move limit reached")) === DUEL_ERRORS.limit);
const verdict = "The server's army commitment does not add up. Do not play this match.";
check("the server's safety verdicts stay exact", safeError(new Error(verdict)) === verdict);
check("an empty or technical failure reads as the general one", safeError(undefined).startsWith("We couldn't") && safeError(new Error("TypeError: Cannot read properties of undefined (reading 'tx')")).startsWith("We couldn't"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
