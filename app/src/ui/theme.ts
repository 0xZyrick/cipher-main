// Two full themes: "table" (wartime wood table) and "blueprint" (dark drafting-table, Kards-style).
export type Theme = "table" | "blueprint";
const KEY = "cfc_theme_v1";

export function loadTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "blueprint" ? "blueprint" : "table";
  } catch {
    return "table";
  }
}
export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode */
  }
}
