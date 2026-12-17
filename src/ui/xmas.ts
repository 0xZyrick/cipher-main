// Christmas event: on by itself from 22 December to 2 January (player's local date).
// Add ?xmas=1 to the address to preview it any day.
const KEY = "cfc_xmas_off";

export function xmasInSeason(now = new Date()): boolean {
  if (new URLSearchParams(location.search).get("xmas") === "1") return true;
  const m = now.getMonth(), d = now.getDate();
  return (m === 11 && d >= 22) || (m === 0 && d <= 2);
}
export function xmasOff(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function setXmasOff(off: boolean): void {
  try { localStorage.setItem(KEY, off ? "1" : "0"); } catch { /* private mode */ }
}
