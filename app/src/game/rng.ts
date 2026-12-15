// Seeded RNG (mulberry32) — the deterministic core required by D10.
// State lives on the battle state so any match replays identically from its seed.
export type RngState = number;

export function initRng(seed: number): RngState {
  return seed >>> 0;
}

/** Mutates the state in place and returns a float in [0,1). */
export function nextFloat(s: { rngState: number }): number {
  let t = (s.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextInt(s: { rngState: number }, n: number): number {
  return Math.floor(nextFloat(s) * n);
}

/** Fisher-Yates shuffle driven by the seeded state. */
export function shuffle<T>(s: { rngState: number }, arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = nextInt(s, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
