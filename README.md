# Cipher: Field Command

Hidden-rank tactics in the Stratego tradition, wrapped in a roguelike campaign.
Production build ported from the verified prototype (`Cipher_Field_Command (1).html`)
per the Consolidated Design & Build Blueprint v1.1.

## Stack

- **React 18 + TypeScript 5** (strict mode, zero `any`)
- **Vite 6** — production bundling, hashed assets, code-split React vendor chunk
- Engine as **pure TypeScript modules** — no UI coupling; the interface consumes engine events
- **Seeded RNG (mulberry32)** injected everywhere — any match replays identically from its seed (D10, the StarkNet prerequisite)
- Persistence via a localStorage adapter (`src/campaign/save.ts`); social login and the wallet plug into the same interface later

## Run it

```bash
npm install
npm run dev        # dev server
npm run build      # type-check + production bundle → dist/
npm run preview    # serve the production build locally
npm test           # engine unit tests (51 assertions, plain node)
```

The `dist/` folder is a ready-to-deploy static site (any static host / CDN).
No server-side code exists or is needed — the game is fully client-side.

## Firebase Analytics

To enable analytics, create a Firebase web app with Google Analytics enabled and
copy its public web app configuration into `.env.local` (see `.env.example`).
Analytics initializes when the API key, app ID, and measurement ID are
configured and the browser supports Firebase Analytics; otherwise the game runs without it.
Deployments must provide the same `VITE_FIREBASE_*` values at build time.

The app records screen views and funnel milestones: login completion, campaign
opens/completions/abandonment, and on-chain and normal battle starts/results.
Event parameters are limited to screen, mode, mission, outcome, turn count,
star count, and guest/account method; names and wallet addresses are not sent.
Firebase may also collect its standard session/device identifiers and technical
metadata. Visitors can turn analytics off or on with the `A` control in the
top-right; that preference is stored separately from game progress. Collection
starts enabled unless a visitor has opted out, so use a prior-consent gate
instead where required by your audience's jurisdiction.

The same events are also sent to Vercel Web Analytics. Enable Web Analytics in
the Vercel project dashboard and redeploy; Vercel requires no additional client
configuration. Both providers receive the events while enabled.

## Architecture

```
src/
  analytics/index.ts # shared Firebase and Vercel Analytics events
  game/            # the engine (pure, seeded, UI-free)
    types.ts       # Piece, Board, BattleState, events
    rng.ts         # mulberry32 seeded generator
    ranks.ts       # rank values, army composition, clash resolution
    board.ts       # movement, hazards, tower, extraction band, order costs
    engine.ts      # battle state machine: deploy, rounds, orders, outcomes
    ai.ts          # seen-information AI + data-driven profiles (Fortress/Blitz/Shadow)
    missions.ts    # mission metadata and briefs
    engine.test.ts # unit tests (node --experimental-strip-types)
  campaign/
    graph.ts       # verified 7-node graph: a → b,c → d,e,f → g(final)
    upgrades.ts    # 4 supply-drop perks
    save.ts        # localStorage persistence adapter
  audio/sound.ts   # 6 embedded sounds + music loop
  ui/screens/      # Boot, Login, Home, NormalSetup, MapScreen, Briefing, Battle, Debrief
  ui/components.tsx
  App.tsx          # screen spine: Boot → Login → Home → Normal / Challenge
```

## What is implemented (all blueprint phases)

- Full battle rules: hidden ranks, Scout lines, Spy/Marshal/General, Miner/Bomb,
  ties (+0.5 veteran bonus), HQ capture (HQ locked to the back row), veterancy chevrons (traits at 2 kills),
  4 hazard tiles, King of the Hill (2x2 centre, first to 5 Control), Night Storm rain
  (2 of every 4 rounds), Extraction band (tiles 17–22), Sabotage depots (wreck 2 of 3 dug-in Scouts)
- Tactical Orders: Intercept 2 CP / Smoke 3 CP / Airdrop 4 CP; CP from won clashes
  and Rail yard tower holds; no cap (verified engine truth)
- Enemy AI that acts only on information it has actually seen, with three
  data-driven weight profiles
- Challenge campaign: the 7-node MGRS map with locked/current/cleared/starred
  medallions, free Supply Drop picks (3 random un-owned perks), Recon Post
  (peek 4 cards or clear a hazard), roster carry-over with permanent losses (D6),
  node-start snapshot for Re-Deploy Forces
- Debriefs shared by both modes: victory newspaper and defeat dossier (D7) with
  three stamped gold medals — Objective / No Officers Lost / Under 15 Turns (D4) —
  and a generated intel note on every defeat
- Boot (Zyrick Studio moment), Login (guest tutorial + mock social sign-in, silent
  wallet stub), Home hub (Spectator parked and hidden, D1)
- Persistence across reloads; the campaign resumes from the map
- The layout fix: mission sheet, orders and manual live in the left rail, trays and
  log in the right rail; the board is sized by its own formula and renders
  ~70–96 px cards on desktop and ~45 px on a 375 px phone, with zero horizontal overflow
- Full clash animation: slide arrow, impact flash, screen shake, 22 sparks,
  burn-out of the loser, stamped verdict; staggered board reveal; music and SFX toggles

## Working defaults (overrule with one line)

- If a roster falls below 8 units, fresh **conscripts** fill the gap so every mission stays playable
- The HQ is always present (its loss ends the battle, so it can never be permanently lost)
- Guest tutorial = guided hints on a Coastline battle (full scripted tutorial parked)
- Enemy per mission: Coastline garrison (the prototype's exact weights), Rail yard
  Fortress, Enemy command Blitz, Extraction Shadow

## Constants (same rules as the CipherGame contract)

Board 48 tiles (8×6) · cards 3:4 · blocked {16,23,24,31} · your zone 32–47, HQ on 40–47 ·
army 16 cards (4 Scouts, 3 Generals, 3 Miners, 3 Bombs, Marshal, Spy, HQ) ·
ranks HQ 0 / Spy 1 / Scout 2 / Miner 3 / General 8 / Marshal 10 ·
a Spy that strikes a Marshal or General wins, for both sides.

Offchain only (the contract cannot check these yet): tower {19,20,27,28} (hold more of the four
squares at the end of your turn to score; first to 5) · extraction 17–22 · airdrop 40–47 ·
depots 2 of 3 · orders 2/3/4 CP · rain 2-of-4 rounds · upgrades.
