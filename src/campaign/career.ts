// Commander career: XP from every battle, levels with army titles. Stored in the save as { xp }.
export const TITLES = ["Recruit", "Private", "Corporal", "Sergeant", "Staff Sergeant", "Master Sergeant", "Sergeant Major", "Warrant Officer", "Chief Warrant Officer", "Field Commander"];

/** XP needed to go from this level to the next (grows every level, so level 2 is one win away). */
const need = (level: number) => 120 * level;

export const titleFor = (level: number) => TITLES[Math.min(level - 1, TITLES.length - 1)];

export function careerFor(xp: number) {
  let level = 1;
  let into = xp;
  while (into >= need(level)) { into -= need(level); level++; }
  return { level, into, need: need(level), pct: into / need(level), title: titleFor(level) };
}

export function xpForBattle(o: { victory: boolean; stars: number; mode: string; final: boolean }): { total: number; lines: [string, number][] } {
  const lines: [string, number][] = o.victory ? [["Victory", 100]] : [["Fought on", 30]];
  if (o.victory && o.stars > 0) lines.push([`Stars x${o.stars}`, o.stars * 25]);
  if (o.victory && o.mode === "ranked") lines.push(["Ranked win", 40]);
  if (o.victory && o.final) lines.push(["Campaign won", 150]);
  return { total: lines.reduce((a, [, n]) => a + n, 0), lines };
}
