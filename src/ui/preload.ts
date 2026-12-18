// Image preloading. `ready` resolves only after the image is fully decoded, so nothing ever paints half-loaded.
const cache = new Map<string, Promise<void>>();
const held: HTMLImageElement[] = []; // keeps decoded pictures in memory for the whole visit

export function ready(src: string): Promise<void> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
      held.push(img);
      const done = () => resolve();
      if (img.decode) img.decode().then(done, done);
      else {
        img.onload = done;
        img.onerror = done;
      }
    });
    cache.set(src, p);
  }
  return p;
}

/** Fire and forget: warm the browser cache for the next screens. */
export function warm(srcs: string[]): void {
  for (const s of srcs) void ready(s);
}

export const BOOM_SHEET = "/assets/boom_sheet.webp";
// Every picture the game shows. Boot waits for all of them, so no screen ever paints one half loaded.
export const SCENE_ASSETS = [
  "/assets/ui/bg_war.webp",
  "/assets/ui/logo_cipher.webp",
  "/assets/ui/emblem_helmet.webp",
  "/assets/ui/iron.webp",
  "/assets/board_tex.webp",
  "/assets/logo/cipher-emblem.webp",
  "/assets/logo/cipher-icon.webp",
  "/assets/logo_zyrick.webp",
  "/assets/logo_wippo.webp",
  "/assets/frame_btn.webp",
  "/assets/frame_plate.webp",
  "/assets/frame_sheet.webp",
  "/assets/frame_tray.webp",
  "/assets/boom_sheet.webp",
  "/assets/star_gold.webp",
  "/assets/prop_crate.webp",
  "/assets/hazard.webp",
  "/assets/paper.webp",
  "/assets/paper_victory.webp",
  "/assets/paper_defeat.webp",
  "/assets/map.webp",
  "/assets/map_paper.webp",
  "/assets/desk.webp",
  "/assets/bg_wood.webp",
  "/assets/army/card_back.webp",
  "/assets/army/card_flag.webp",
  "/assets/card_spy.webp",
  "/assets/army/card_scout.webp",
  "/assets/army/card_miner.webp",
  "/assets/army/card_general.webp",
  "/assets/army/card_marshal.webp",
  "/assets/army/card_bomb.webp",
  "/assets/order_intel.webp",
  "/assets/order_smoke.webp",
  "/assets/order_drop.webp",
  "/assets/profile_garrison.webp",
  "/assets/profile_fortress.webp",
  "/assets/profile_blitz.webp",
  "/assets/profile_shadow.webp",
  "/assets/terrain_coastline.webp",
  "/assets/terrain_railyard.webp",
  "/assets/terrain_enemycommand.webp",
  "/assets/terrain_extraction.webp",
  "/assets/terrain_nightstorm.webp",
  "/assets/rank_cadet.webp",
  "/assets/rank_captain.webp",
  "/assets/rank_colonel.webp",
  "/assets/rank_general.webp",
  "/assets/rank_lieutenant.webp",
  "/assets/rank_major.webp",
  "/assets/rank_rookie.webp",
  "/assets/bomb.gif",
];
