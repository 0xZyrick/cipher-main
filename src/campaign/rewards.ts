// Unlocks: the first comes with the first battle, the rest with level titles.
// Derived from career XP, so nothing extra is saved. All apply automatically; ranked is never affected.
import { careerFor } from "./career.ts";

export const REWARDS = [
  { level: 1, name: "Signal Flare", text: "Start every battle with 2 CP, enough for an Intercept." },
  { level: 2, name: "Night table", text: "A moonlit war table." },
  { level: 3, name: "Forward Observer", text: "One enemy card is shown as each battle opens." },
  { level: 4, name: "Desert table", text: "A sun-bleached war table." },
  { level: 5, name: "Veteran Officers", text: "Your Marshal and one General start promoted." },
];

export const unlockedAt = (xp: number) => (xp > 0 ? REWARDS.filter((r) => r.level <= careerFor(xp).level) : []);
export const newUnlocks = (before: number, after: number) => unlockedAt(after).filter((r) => !unlockedAt(before).includes(r));

export function perksFor(xp: number) {
  const has = (name: string) => unlockedAt(xp).some((r) => r.name === name);
  return {
    cp: has("Signal Flare") ? 2 : 0,
    peek: has("Forward Observer") ? 1 : 0,
    vets: has("Veteran Officers"),
    table: has("Desert table") ? "desert" : has("Night table") ? "night" : "",
  };
}
