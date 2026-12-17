// Night storm on the chain side: the rain schedule must match the table's, and a grounded Scout takes one step.
import { COASTLINE, CONTROL_TARGET, ENEMYCOMMAND, EXTRACTION, GENERAL, NIGHTSTORM, SCOUT, TOWER, holdScore, legalMoves, raining, vipIndex, type Board } from "./engine.ts";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) { pass++; console.log(`  ok  ${name}`); } else { fail++; console.error(`FAIL  ${name}`); }
}

// the table raises rain when `turns % 4 >= 2`, one turn being a move by each side; the contract counts single moves
let same = true;
for (let turns = 0; turns < 40; turns++) {
  const table = turns % 4 >= 2;
  if (raining(NIGHTSTORM, turns * 2) !== table || raining(NIGHTSTORM, turns * 2 + 1) !== table) same = false;
}
check("the contract's rain schedule is the table's", same);
check("Coastline never rains", !raining(COASTLINE, 4) && !raining(COASTLINE, 100));

const board = (): Board => {
  const b: Board = Array(48).fill(null);
  b[26] = { side: 1, rank: SCOUT, kills: 0 }; // row 3, column 2: the lake at 18 blocks the way up, and the one at 29 the end of the row
  b[40] = { side: 1, rank: GENERAL, kills: 0 };
  return b;
};
const from26 = (grounded: boolean) => legalMoves(board(), 1, 1, grounded).filter(([f]) => f === 26).map(([, t]) => t).sort((a, b) => a - b);
check("a dry Scout slides", from26(false).includes(28) && from26(false).includes(34 + 8));
check("a grounded Scout steps once", JSON.stringify(from26(true)) === JSON.stringify([25, 27, 34]));
check("a General is not affected", legalMoves(board(), 1, 1, true).filter(([f]) => f === 40).length === legalMoves(board(), 1, 1, false).filter(([f]) => f === 40).length);

// Rail yard: holding more of the tower than the other side scores, five points win
const yard = (mine: number[], theirs: number[]): Board => {
  const b: Board = Array(48).fill(null);
  mine.forEach((t) => { b[t] = { side: 1, rank: GENERAL, kills: 0 }; });
  theirs.forEach((t) => { b[t] = { side: 2, rank: GENERAL, kills: 0 }; });
  return b;
};
check("the tower is the middle 2x2", JSON.stringify(TOWER) === JSON.stringify([19, 20, 27, 28]) && CONTROL_TARGET === 5);
const c1 = [0, 0, 0];
check("one piece on an empty tower scores", holdScore(yard([19], []), 1, c1) === 1 && c1[1] === 1);
check("a tie scores for nobody", holdScore(yard([19], [28]), 1, [0, 0, 0]) === 0 && holdScore(yard([19], [28]), 2, [0, 0, 0]) === 0);
check("more pieces than the other side scores", holdScore(yard([19, 20], [28]), 1, [0, 0, 0]) === 1);
check("the side that holds less does not score", holdScore(yard([19, 20], [28]), 2, [0, 0, 0]) === 0);
const c5 = [0, 4, 0];
check("the fifth point wins", holdScore(yard([19], []), 1, c5) === 2 && c5[1] === 5);

// Enemy command and Extraction use the contract's mission numbers, and the General to escort is the first one in the army
check("mission numbers match the contract", ENEMYCOMMAND === 2 && EXTRACTION === 3);
check("the General to escort is the first General", vipIndex([0, 1, 2, 2, 3, 8, 3, 3, 2, 2, 8, 8, 10, 11, 11, 11]) === 5);
check("an army without a General has none to escort", vipIndex([0, 1, 2, 2, 3, 3, 3, 10, 2, 2, 11, 11, 11, 1, 1, 1]) === -1);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
