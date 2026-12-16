// Everything the on-chain part needs, read from .env.local. Nothing secret: the RPC key is visible to the browser (testnet only).
const need = (name: string, v: string | undefined): string => {
  if (!v) throw new Error(`${name} is missing. Add it to .env.local and restart npm run dev.`);
  return v.replace(/\/+$/, "");
};

export const GAME_ADDRESS: string =
  import.meta.env.VITE_GAME_ADDRESS ?? "0x3d6321b557e965451325f1885b308cf7a72cdeeaaa68ffbf951ba080aa693cf";
/** Sepolia STRK. Only used by the SDK's getBalance. */
export const STRK = "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";
export const GATEWAY_PROJECT = "zap";
export const GAME_ENTRYPOINTS = ["start_match", "settle_match", "abandon_match"];

export const chainConfig = () => ({
  rpcUrl: need("VITE_RPC_URL", import.meta.env.VITE_RPC_URL),
  paymasterUrl: `${need("VITE_GATEWAY_URL", import.meta.env.VITE_GATEWAY_URL)}/v1/${GATEWAY_PROJECT}`,
  matchUrl: need("VITE_MATCH_URL", import.meta.env.VITE_MATCH_URL),
});

export const txLink = (hash: string) => `https://sepolia.voyager.online/tx/${hash}`;

/**
 * Wakes sleeping Render services (match server + gateway) so the first match doesn't wait 30-60s.
 * Fire-and-forget: a 404 or CORS error is fine, the request only needs to reach the server.
 * Safe to call without the env vars set.
 */
export const warmUpServices = (): void => {
  const urls = [import.meta.env.VITE_MATCH_URL, import.meta.env.VITE_GATEWAY_URL];
  for (const u of urls) {
    if (!u) continue;
    fetch(u.replace(/\/+$/, "") + "/", { mode: "no-cors", cache: "no-store" }).catch(() => {});
  }
};

/** Same wake-up ping, but awaitable (with a time limit) so the boot bar can wait on it. */
export const pingServices = (limitMs = 3500): Promise<void> => {
  const urls = [import.meta.env.VITE_MATCH_URL, import.meta.env.VITE_GATEWAY_URL].filter(Boolean) as string[];
  if (!urls.length) return Promise.resolve();
  const one = (u: string) =>
    Promise.race([
      fetch(u.replace(/\/+$/, "") + "/", { mode: "no-cors", cache: "no-store" }).then(() => undefined, () => undefined),
      new Promise<void>((r) => setTimeout(r, limitMs)),
    ]);
  return Promise.all(urls.map(one)).then(() => undefined);
};
