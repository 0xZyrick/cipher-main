// Christmas event: on by itself from 22 December to 2 January (player's local date).
// Add ?xmas=1 to the address to preview it any day.
const KEY = "cfc_xmas_off";

export function xmasInSeason(now = new Date()): boolean {
  if (new URLSearchParams(location.search).get("xmas") === "1") return true;
  const m = now.getMonth(), d = now.getDate();
  return (m === 11 && d >= 22) || (m === 0 && d <= 2);
}
/** The player's choice if they made one, otherwise on only in season. */
export function xmasOn(): boolean {
  try { const v = localStorage.getItem(KEY); if (v) return v === "0"; } catch { /* private mode */ }
  return xmasInSeason();
}
export function setXmasOff(off: boolean): void {
  try { localStorage.setItem(KEY, off ? "1" : "0"); } catch { /* private mode */ }
}
