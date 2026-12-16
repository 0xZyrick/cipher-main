// Image preloading. `ready` resolves only after the image is fully decoded, so nothing ever paints half-loaded.
const cache = new Map<string, Promise<void>>();

export function ready(src: string): Promise<void> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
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
export const SCENE_ASSETS = [
  "/assets/board_tex.webp",
  "/assets/logo/cipher-emblem.webp",
  "/assets/frame_btn.webp",
  "/assets/card_scout.webp",
  "/assets/card_general.webp",
  "/assets/card_miner.webp",
  "/assets/card_marshal.webp",
  "/assets/card_spy.webp",
  "/assets/card_bomb.webp",
  "/assets/card_flag.webp",
  "/assets/card_back.webp",
  BOOM_SHEET,
  "/assets/star_gold.webp",
  "/assets/prop_crate.webp",
  "/assets/paper.webp",
  "/assets/frame_plate.webp",
  "/assets/order_intel.webp",
  "/assets/order_smoke.webp",
  "/assets/order_drop.webp",
];
