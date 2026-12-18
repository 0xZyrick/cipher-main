# Deploy Cipher to OpenGame (Game Jam #1)

Paste this into your coding agent from the game's project folder:

---

Deploy the game in this folder to OpenGame (https://opengame.io) as my entry for Game Jam #1.
Install the OpenGame CLI with `npm i -g @opengamehq/cli` if it is missing or out of date, then run `opengame setup`; read https://opengame.io/for-agents.md, then follow the AGENTS.md in that CLI package. **Sign in only with my approval, and stop and ask me before every `opengame deploy` or `opengame publish`, since an update to a live game goes live by itself.**

```bash
npm i -g @opengamehq/cli
opengame setup
opengame login
opengame init
opengame jams global-ai-game-jam-2026 --json
opengame check --build --json
opengame deploy --json
```

The setup writes `opengame.json` and asks only for your game's name; you add the rest on the deploy's page. Read the jam's current rules before building. Deploy creates a private preview for you to play.

**Entering Game Jam #1:** once review passes, you choose your track, the models you used and any sponsor track, on the page that shows the review. For a sponsor track, we only need the email of the account you used there.

---

## State of this project (already done)

- `opengame.json` exists: title "Cipher: Field Command", description written, build = `npm run build:jam`, output `dist/`.
- `opengame check . --build --json` **passes** on the jam build.
- The jam build (`npm run build:jam`) is the regular game with the wallet/blockchain layer and the Firebase/GTM analytics replaced by stubs (`src/chain/jam.ts`, `src/chain/jam-starknet.ts`, wired in `vite.config.ts`), because OpenGame entries may not carry wallets, tokens, blockchains or ad pixels. The normal build (`npm run build`) keeps the full on-chain play for your own hosting.
- Sign-in and deploy were NOT run: they need the creator's approval, and the browser login prints a URL you approve yourself.
- After `opengame login`, run `opengame jams global-ai-game-jam-2026 --json` to read the jam's current rules, then `opengame deploy --json` (it stops for your review before anything goes public).
- OpenGame's checker leaves three inconclusive notes about a WebRTC relay (the friend-duel turn relay) and one missing-file reference it cannot locate; neither is a blocker.
