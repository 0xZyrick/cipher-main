import { applyResult, expectedBp, matchBot, rankFor, rankProgress, ratingDelta } from "./elo.ts";
import { buildSettlement, settlementIsValid } from "./contract.ts";
let pass = 0, fail = 0;
const check = (n: string, ok: boolean) => { ok ? pass++ : (fail++, console.log("FAIL  " + n)); if (ok) console.log("  ok  " + n); };
check("1000 v 1400: win +29", ratingDelta(1000, 1400, "win") === 29);
check("1000 v 1400: draw +13", ratingDelta(1000, 1400, "draw") === 13);
check("1000 v 1400: loss -3", ratingDelta(1000, 1400, "loss") === -3);
check("Equal ratings: win +16, loss -16", ratingDelta(1200, 1200, "win") === 16 && ratingDelta(1200, 1200, "loss") === -16);
check("Win and loss deltas mirror for equals", ratingDelta(1300, 1300, "draw") === 0);
let worst = 0;
for (let d = -800; d <= 800; d += 7) {
  const exact = 1 / (1 + 10 ** (-d / 400));
  worst = Math.max(worst, Math.abs(expectedBp(1000 + d, 1000) / 10000 - exact));
}
check(`Integer expected score within 0.1% of exact (worst ${(worst * 100).toFixed(3)}%)`, worst < 0.001);
check("Rating never goes below zero", applyResult(5, 1500, "loss").after >= 0);
check("Rank edges: 799 Rookie, 800 Cadet, 1000 Lieutenant, 1800 General", rankFor(799).name === "Rookie" && rankFor(800).name === "Cadet" && rankFor(1000).name === "Lieutenant" && rankFor(1800).name === "General");
const p = rankProgress(1284);
check("1284 is Captain, 84 in, 116 to Major", p.rank.name === "Captain" && p.into === 84 && p.remaining === 116 && p.next?.name === "Major");
check("General has no next rank", rankProgress(2200).next === null);
check("Matchmaking picks the nearest bot", matchBot(1000).id === "garrison" && matchBot(1290).id === "blitz" && matchBot(2500).id === "shadow");
const s = buildSettlement({ matchId: "0x1", player: "0xabc", opponent: "blitz", opponentRating: 1300, result: "win", before: 1000, season: 1 });
check("Settlement validates, and a tampered one does not", settlementIsValid(s) && !settlementIsValid({ ...s, after: s.after + 5 }));
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
