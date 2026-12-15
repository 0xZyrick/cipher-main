// Supply drop perks — free permanent upgrades, exactly as coded in the source of truth.
import type { UpgradeId } from "../game/types.ts";

export interface UpgradeMeta {
  id: UpgradeId;
  name: string;
  desc: string;
}

export const UPGRADES: UpgradeMeta[] = [
  { id: "night", name: "Night vision", desc: "Scouts reveal adjacent enemies after moving" },
  { id: "vets", name: "Veteran officers", desc: "Marshal and one General start promoted" },
  { id: "signals", name: "Signal corps", desc: "Start every battle with 3 CP" },
];

export function upgradeMeta(id: UpgradeId): UpgradeMeta {
  return UPGRADES.find((u) => u.id === id)!;
}

/** Three random un-owned perks, in random order (the supply crate pick). */
export function offerPicks(owned: UpgradeId[], rand: () => number): UpgradeId[] {
  const pool = UPGRADES.filter((u) => !owned.includes(u.id)).map((u) => u.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
