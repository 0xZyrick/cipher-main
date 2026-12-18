import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Jam mode (npm run build:jam): OpenGame entries may not carry crypto wallets, tokens
 * or blockchains, so every chain module the app imports resolves to src/chain/jam.ts
 * and Privy, Starknet and the wallet SDK drop out of the bundle. The normal build
 * (npm run build) is untouched and keeps the full on-chain ranked play.
 */
const JAM_CHAIN = /(^|\/)chain\/(session\.tsx|config\.ts|duelChain\.ts|guest\.ts|rankedMatch\.ts|identity\.ts|wallet\.ts|onchain\.ts|duel\.ts)$/;
const JAM_SCREENS = /(^|\/)ui\/screens\/(Duel|Leaderboard)\.tsx$/;
const JAM_ANALYTICS = /(^|\/)analytics\/index\.ts$/;
const JAM_STUB = fileURLToPath(new URL("./src/chain/jam.ts", import.meta.url));
const JAM_STARKNET = fileURLToPath(new URL("./src/chain/jam-starknet.ts", import.meta.url));

/** resolveId sees the raw specifier, so the relative chain imports are caught before Vite resolves them. */
function jamStub(mode: string): Plugin {
  return {
    name: "jam-chain-stub",
    enforce: "pre",
    resolveId(source) {
      // the .ts suffix keeps Vite's esbuild transform running on the virtual module
      if (mode !== "jam") return null;
      if (JAM_CHAIN.test(source) || JAM_ANALYTICS.test(source)) return "\0jam-chain-stub.ts";
      if (JAM_SCREENS.test(source)) return "\0jam-screen-stub.ts";
      if (source === "starknet") return "\0jam-starknet.ts";
      return null;
    },
    load(id) {
      if (id === "\0jam-chain-stub.ts") return readFileSync(JAM_STUB, "utf-8");
      if (id === "\0jam-screen-stub.ts") return "export const Duel = () => null; export const Leaderboard = () => null;";
      if (id === "\0jam-starknet.ts") return readFileSync(JAM_STARKNET, "utf-8");
      return null;
    },
  };
}

export default defineConfig(({ mode }) => ({
  define: { __JAM__: JSON.stringify(mode === "jam") },
  plugins: [react(), jamStub(mode)],
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
        },
      },
    },
  },
}));
