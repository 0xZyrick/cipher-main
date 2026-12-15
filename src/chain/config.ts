// Everything the on-chain part needs, read from .env.local. Nothing secret: the RPC key is visible to the browser (testnet only).
const need = (name: string, v: string | undefined): string => {
  if (!v) throw new Error(`${name} is missing. Add it to .env.local and restart npm run dev.`);
  return v.replace(/\/+$/, "");
};

export const GAME_ADDRESS: string =
  import.meta.env.VITE_GAME_ADDRESS ?? "0x3d6321b557e965451325f1885b308cf7a72cdeeaaa68ffbf951ba080aa693cf";
/** Sepolia STRK. Only used by the SDK's getBalance. */
export const STRK = "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";
export const GATEWAY_PROJECT = "cipher";
export const GAME_ENTRYPOINTS = ["start_match", "settle_match", "abandon_match"];

export const chainConfig = () => ({
  rpcUrl: need("VITE_RPC_URL", import.meta.env.VITE_RPC_URL),
  paymasterUrl: `${need("VITE_GATEWAY_URL", import.meta.env.VITE_GATEWAY_URL)}/v1/${GATEWAY_PROJECT}`,
  matchUrl: need("VITE_MATCH_URL", import.meta.env.VITE_MATCH_URL),
});

export const txLink = (hash: string) => `https://sepolia.voyager.online/tx/${hash}`;
