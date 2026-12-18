// Card art is visual only: ranks and rules never change.
export type Skin = "army" | "animals";
const KEY = "cfc_skin_v1";
let skin: Skin = "army";
try { if (localStorage.getItem(KEY) === "animals") skin = "animals"; } catch { /* private mode */ }
export const getSkin = () => skin;
export function saveSkin(s: Skin): void {
  skin = s;
  try { localStorage.setItem(KEY, s); } catch { /* private mode */ }
}
export const cardImg = (t: string) => `/assets/${skin === "animals" ? "animal/" : "army/"}card_${t}.webp`;
