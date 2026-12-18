// Plays two DuelGame clients against each other through an in-memory relay, to the end of a game.
import { DuelGame, startHash, type Posted, type Relay, type Msg, type Side, type ChainDuel } from "./duel.ts";
import { armyRoot, poseidon } from "./engine.ts";
const hx = (x: string | number | bigint) => "0x" + BigInt(x).toString(16);

class Mem implements Relay {
  log: Posted[] = [];
  async post(_d: number, side: Side, body: Msg) { this.log.push({ seq: this.log.length + 1, side, body: JSON.parse(JSON.stringify(body)) }); }
  async poll(_d: number, after: number) { return this.log.filter((p) => p.seq > after); }
}

let finished = 0;
for (let game = 0; game < 40; game++) {
  const relay = new Mem();
  const terms = { layout: 1, mission: game % 3 === 1 ? 1 : game % 3 === 2 ? 4 : 0, ranked: false, ratingGap: 0 };
  const hp = DuelGame.prepare(DuelGame.randomRanks(1), 1), ap = DuelGame.prepare(DuelGame.randomRanks(2), 2);
  let home = new DuelGame(7, 1, hp.army, hp.key, terms, relay); let away = new DuelGame(7, 2, ap.army, ap.key, terms, relay);
  const chainDuel = { creatorRoot: away.root, joinerRoot: home.root, creatorKey: ap.key.pub, joinerKey: hp.key.pub, layout: terms.layout, mission: terms.mission, ranked: false } as unknown as ChainDuel;
  const c = { chainId: "0x534e5f5345504f4c4941", game: "0x123" };
  home.begin(c, chainDuel); away.begin(c, chainDuel);
  if (home.hashes[0] !== startHash(c.chainId, c.game, 7, away.root, home.root)) throw new Error("start hash");
  await home.hello(); await away.hello();
  let steps = 0;
  while (!(home.over && away.over) && steps++ < 4000) {
    await home.sync(); await away.sync();
    if (steps === 25 + game) {
      // both players close the tab and come back: rebuild from the saved games
      const h2 = DuelGame.fromSave(JSON.parse(JSON.stringify(home.toSave())), relay), a2 = DuelGame.fromSave(JSON.parse(JSON.stringify(away.toSave())), relay);
      h2.begin(c, chainDuel); a2.begin(c, chainDuel);
      if (h2.moves.length !== home.moves.length || JSON.stringify(h2.mirror) !== JSON.stringify(home.mirror)) throw new Error("home resumed differently");
      if (JSON.stringify(a2.mirror) !== JSON.stringify(away.mirror)) throw new Error("away resumed differently");
      home = h2; away = a2;
    }
    const mover = home.myTurn ? home : away.myTurn ? away : null;
    if (home.over || away.over) { await home.sync(); await away.sync(); if (home.over && away.over) break; }
    if (!mover || mover.over) continue;
    const legal = mover.legal();
    if (!legal.length) continue;
    await mover.move(legal[Math.floor(Math.random() * legal.length)]!);
  }
  await home.sync(); await away.sync();
  if (!home.over || !away.over) { console.log(`game ${game}: not finished in ${home.moves.length} moves (random play)`); continue; }
  if (home.over.winner !== away.over.winner) throw new Error(`disagree: ${JSON.stringify(home.over)} vs ${JSON.stringify(away.over)}`);
  if (home.moves.length !== away.moves.length || home.hashes.at(-1) !== away.hashes.at(-1)) throw new Error("histories differ");
  const winner = home.over.winner === 1 ? home : away;
  const cd = winner.settleCalldata();
  if (!cd) throw new Error("winner has no settle calldata");
  winner.submitCalldata();
  finished++;
}
console.log(`ok: ${finished}/40 random duels played to the end and agreed`);
