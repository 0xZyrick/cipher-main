// Engine unit tests — the Phase A definition of done, run with plain node.
// node --experimental-strip-types src/game/engine.test.ts
import { createBattle, tryMove, useIntel, useSmokeOrder, useAirdrop, canOrder, battleOutcome, deploySwap, autoDeploy, lockFormations } from "./engine.ts";
import { legalMoves, TOWER, EXT_BAND } from "./board.ts";
import { resolveClash, buildArmy } from "./ranks.ts";
import type { BattleState, Piece } from "./types.ts";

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

function mk(t: Piece["t"], side: 0 | 1, k = 0): Piece {
  return { id: `x${Math.random()}`, t, side, k, seen: false, moved: false };
}

/** Craft a battle with a custom board (tiles 0-47) for scenario testing. */
function scenario(board: (Piece | null)[], opts: Partial<Parameters<typeof createBattle>[0]> = {}): BattleState {
  const s = createBattle({
    mission: "coastline",
    profile: "garrison",
    upgrades: [],
    roster: [],
    seed: 12345,
    ...opts,
  });
  s.board = board;
  s.phase = "battle";
  s.turn = 1;
  s.rain = false;
  return s;
}

const empty = () => Array(48).fill(null) as (Piece | null)[];

// ---------- clash resolution ----------
check("Spy beats Marshal when attacking", resolveClash(mk("spy", 1), mk("marshal", 0)).result === "a");
check("Marshal beats Spy when attacking", resolveClash(mk("marshal", 1), mk("spy", 0)).result === "a");
check("Miner defuses Bomb", resolveClash(mk("miner", 1), mk("bomb", 0)).result === "a");
check("Bomb destroys a Scout", resolveClash(mk("scout", 1), mk("bomb", 0)).result === "d");
check("HQ capture wins", resolveClash(mk("scout", 1), mk("flag", 0)).result === "a");
check("Equal ranks destroy both", resolveClash(mk("general", 1), mk("general", 0)).result === "both");
check("Veteran General (+0.5) beats plain General", resolveClash(mk("general", 1, 1), mk("general", 0)).result === "a");
check("Spy beats General when attacking", resolveClash(mk("spy", 1), mk("general", 0)).result === "a");
check("Spy beats a veteran Marshal when attacking", resolveClash(mk("spy", 1), mk("marshal", 0, 2)).result === "a");
check("The enemy Spy gets the same rule", resolveClash(mk("spy", 0), mk("general", 1)).result === "a");
check("General striking the Spy wins", resolveClash(mk("general", 1), mk("spy", 0)).result === "a");

// ---------- army building ----------
{
  const units = buildArmy(1, null, () => 0.3);
  check("Base army has 16 cards", units.length === 16);
  const counts = units.reduce((m, u) => m.set(u!.t, (m.get(u!.t) ?? 0) + 1), new Map<string, number>());
  const want = { flag: 1, spy: 1, marshal: 1, general: 3, miner: 3, scout: 4, bomb: 3 };
  check("Exact composition, no Decoy", counts.size === 7 && Object.entries(want).every(([t, n]) => counts.get(t) === n));
  const roster = [{ t: "scout" as const, k: 2 }, { t: "general" as const, k: 1 }, { t: "flag" as const, k: 0 }];
  const carried = buildArmy(1, roster, () => 0.5).filter((u) => u !== null);
  check("Roster carries chevrons and pads to 8 conscripts", carried.length === 8 && carried.find((u) => u!.t === "scout")!.k === 2);
}

// ---------- movement ----------
{
  const s = scenario(empty());
  s.board[35] = mk("scout", 1);
  const mv = legalMoves(s, 35);
  check("Scout slides the whole column", mv.includes(3) && mv.includes(43));
  check("Scout slides the row without wrapping", mv.includes(32) && mv.includes(39) && !mv.includes(31) && !mv.includes(40));
  s.board[35]!.k = 2;
  const diag = legalMoves(s, 35);
  check("Scout with 2 chevrons gains diagonals", diag.includes(26) && diag.includes(28) && diag.includes(14));
  s.board[42] = mk("scout", 1);
  const up = legalMoves(s, 42);
  check("Lakes (tiles 18 and 29) stop movement", up.includes(34) && up.includes(26) && !up.includes(18) && !up.includes(10) && s.hazards.join() === "18,29");
}
{
  const s = scenario(empty(), { mission: "nightstorm" });
  s.rain = true;
  s.board[35] = mk("scout", 1);
  const mv = legalMoves(s, 35);
  check("Rain grounds Scouts (single steps)", mv.length === 4 && !mv.includes(18));
}
{
  const s = scenario(empty());
  s.board[11] = mk("scout", 1);
  s.board[27] = mk("bomb", 0);
  const mv = legalMoves(s, 11);
  check("Enemy piece is an attack target that ends the slide", mv.includes(27) && !mv.includes(35));
  const d = mk("scout", 0);
  d.depot = true;
  s.board[5] = d;
  check("A depot Scout never moves", legalMoves(s, 5).length === 0);
}

// ---------- battle flow ----------
{
  const b = empty();
  b[36] = mk("scout", 1);
  b[28] = mk("flag", 0);
  b[8] = mk("general", 0);
  const s = scenario(b);
  const ev = tryMove(s, 36, 28);
  check("Capturing the HQ wins", s.over === "victory");
  check("Win event emitted", ev.some((e) => e.type === "win"));
}
{
  const b = empty();
  b[36] = mk("marshal", 1);
  b[28] = mk("scout", 0);
  b[10] = mk("flag", 0);
  const s = scenario(b);
  const before = s.cp;
  tryMove(s, 36, 28);
  check("Won clash grants +1 CP", s.cp === before + 1);
  check("Winner gains a chevron", s.board[28]!.k === 1);
}
{
  // King of the Hill: score only while holding more of the 2x2 than the other side
  check("Tower is the 2x2 centre", TOWER.join() === "19,20,27,28");
  const b = empty();
  b[35] = mk("general", 1);
  b[47] = mk("miner", 1);
  b[0] = mk("general", 0);
  b[7] = mk("flag", 0);
  const s = scenario(b, { mission: "railyard" });
  tryMove(s, 35, 27);
  check("One square against none scores Control + CP", s.control[1] === 1 && s.cp === 1);
  s.board[20] = mk("bomb", 0);
  tryMove(s, 47, 46);
  check("A contested tower scores for neither", s.control[1] === 1 && s.control[0] === 0);
  s.board[20] = null;
  s.control[1] = 4;
  tryMove(s, 46, 47);
  check("Fifth point wins the Rail yard", s.over === "victory");
}
{
  const b = empty();
  b[36] = mk("spy", 1);
  b[10] = mk("flag", 0);
  b[12] = mk("scout", 0);
  const s = scenario(b);
  s.lost.push(mk("miner", 1), mk("marshal", 1));
  s.cp = 20;
  const enemyScout = s.board[12]!;
  check("Intercept costs 2 CP and reveals", useIntel(s, 12) === enemyScout && s.cp === 18 && !enemyScout.seen);
  check("Smoke costs 3 CP and blocks a square", useSmokeOrder(s, 30) && s.smoke?.i === 30 && s.cp === 15);
  check("Airdrop eligible after rank<=3 loss", canOrder(s, "drop"));
  check("Airdrop refused in front of the back row", useAirdrop(s, 39) === null);
  const dropped = useAirdrop(s, 40);
  check("Airdrop lands on tiles 40-47", dropped?.t === "miner" && s.board[40] === dropped && s.cp === 11);
}
{
  check("Extraction line is tiles 17-22 minus the lake at 18", EXT_BAND.join() === "17,19,20,21,22");
  const b = empty();
  const gen = mk("general", 1);
  gen.vip = true;
  b[25] = gen;
  b[8] = mk("flag", 0);
  b[0] = mk("general", 0);
  const s = scenario(b, { mission: "extraction" });
  tryMove(s, 25, 17);
  check("VIP General reaching the line wins", s.over === "victory");
}
{
  const b = empty();
  const gen = mk("general", 1);
  gen.vip = true;
  b[25] = gen;
  b[17] = mk("marshal", 0);
  b[10] = mk("flag", 0);
  const s = scenario(b, { mission: "extraction" });
  tryMove(s, 25, 17);
  check("Losing the VIP General loses the mission", s.over === "defeat");
}
{
  const b = empty();
  b[36] = mk("miner", 1);
  const d1 = mk("scout", 0);
  d1.depot = true;
  b[28] = d1;
  const d2 = mk("scout", 0);
  d2.depot = true;
  b[21] = d2;
  b[3] = mk("general", 0);
  b[10] = mk("flag", 0);
  const s = scenario(b, { mission: "enemycommand" });
  tryMove(s, 36, 28);
  check("First depot wrecked, battle continues", s.depotsWrecked === 1 && !s.over);
  s.board[20] = s.board[28];
  s.board[28] = null;
  tryMove(s, 20, 21);
  check("Second depot wins Enemy command", s.over === "victory");
}
{
  // determinism: same seed replays identically
  const run = () => {
    const s = createBattle({ mission: "nightstorm", profile: "blitz", upgrades: [], roster: [], seed: 777 });
    lockFormations(s);
    let first = "";
    for (let i = 0; i < 6 && !s.over; i++) {
      // player passes by moving scout back and forth; enemy replies
      const moves = legalMoves(s, 32); // some friendly tile
      void moves;
      const ev = tryMove(s, ...(pickPlayerMove(s) as [number, number]));
      void ev;
      if (i === 0) first = `${s.last?.[0]}-${s.last?.[1]}`;
    }
    return `${first}|cp${s.cp}|t${s.turns}|over${s.over}`;
  };
  function pickPlayerMove(s: BattleState): [number, number] {
    for (let i = 32; i < 48; i++) {
      const mv = legalMoves(s, i);
      if (mv.length) return [i, mv[0]];
    }
    return [32, 32];
  }
  const a = run();
  const b = run();
  check(`Same seed replays identically (${a} vs ${b})`, a === b);
}
{
  // deploy helpers
  const s = createBattle({ mission: "coastline", profile: "garrison", upgrades: [], roster: [], seed: 42 });
  check("Battle starts in deploy phase", s.phase === "deploy");
  check("Your army fills tiles 32-47", s.board.slice(32).every((p) => p && p.side === 1));
  check("Enemy army fills tiles 0-15", s.board.slice(0, 16).every((p) => p && p.side === 0));
  const hq = () => s.board.findIndex((p) => p?.side === 1 && p.t === "flag");
  check("HQ cannot be swapped off the back row", !deploySwap(s, hq(), 32) && !deploySwap(s, 33, hq()) && hq() >= 40);
  check("HQ can move along the back row", deploySwap(s, hq(), hq() === 40 ? 41 : 40) && hq() >= 40);
  let ok = true;
  for (let seed = 0; seed < 500; seed++) {
    const t = createBattle({ mission: "coastline", profile: "garrison", upgrades: [], roster: [{ t: "scout", k: 0 }], seed });
    autoDeploy(t);
    ok &&= t.board.findIndex((p) => p?.side === 1 && p.t === "flag") >= 40;
    ok &&= t.board.findIndex((p) => p?.side === 0 && p.t === "flag") < 8;
  }
  check("Both HQs stay on their back rows, even with a small roster", ok);
  const layout = (seed: number) => createBattle({ mission: "coastline", profile: "garrison", upgrades: [], roster: [], seed }).board.slice(0, 16).map((p) => p!.t).join();
  check("Enemy formation differs between games", layout(1) !== layout(2) && layout(1) === layout(1));
  const c = createBattle({ mission: "enemycommand", profile: "blitz", upgrades: ["vets"], roster: [], seed: 9 });
  check("Three enemy Scouts carry depots", c.board.filter((p) => p?.depot && p.side === 0 && p.t === "scout").length === 3);
  check("Veteran officers: Marshal and one General", c.board.filter((p) => p?.side === 1 && p.k === 1).length === 2);
  lockFormations(s);
  check("Lock formations starts the battle", s.phase === "battle");
}
{
  // outcome report for the debrief
  const b = empty();
  b[36] = mk("marshal", 1, 2);
  b[28] = mk("flag", 0);
  const s = scenario(b);
  tryMove(s, 36, 28);
  const out = battleOutcome(s);
  check("Outcome reports survivors with chevrons", out.victory && out.survivors.length === 1 && out.survivors[0].k === 3);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
