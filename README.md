Cipher: Field Command

A hidden-rank tactics game in the Stratego tradition, played on a wartime table. Every card is face down to your opponent, every capture is a gamble, and the whole thing runs in the browser on phone and desktop. Built by Zyrick Studio, powered by Starknet.

Cipher has two halves that share one rulebook:

Offline play. Normal, Ranked and Campaign battles against a bot that only acts on what it has actually seen.
On-chain play. Your army is committed on Starknet as salted hashes before the first move. Ranks are revealed only when a fight needs them, and the finished game is checked and settled in one transaction.
The game

The board. 8 by 6 tiles (48 in total). Tiles 16, 23, 24 and 31 are blocked. Your zone is tiles 32 to 47.

The army. 16 cards: 1 HQ, 1 Spy, 1 Marshal, 3 Generals, 3 Miners, 4 Scouts and 3 Bombs.

Card	Rank	Notes
HQ	0	Never moves. Lose it and the battle is over. Starts on your back row.
Spy	1	Wins if it strikes a Marshal or a General first, for both sides.
Scout	2	Moves in straight lines.
Miner	3	The only card that defuses a Bomb.
General	8	
Marshal	10	Highest rank.
Bomb	n/a	Never moves. Destroys any attacker except a Miner.

Higher rank wins, equal ranks destroy each other. Cards that win fights earn veteran chevrons: the first gives an edge in a tie, the second unlocks a trait.

Modes

Mode	What it is
Normal	Pick one of five battlegrounds through its door and play it once.
Ranked	An on-chain match against a bot matched to your rating. The only mode that moves your rating.
Campaign	A seven-node war map. Win battles, take supply drops and recon posts, carry your veterans forward.
Multiplayer	Present in the menu, muted until it ships.

The five battlegrounds

Door	Battle	Objective	Enemy
I	Coastline	Capture the enemy HQ	Coastal garrison
II	Rail yard	Hold the radio tower (the 2 by 2 centre). First to 5 Control wins.	Fortress
III	Enemy command	Wreck 2 of 3 depots, held by dug-in enemy Scouts that never move	Blitz
IV	Extraction	Escort the VIP General to the extraction band (tiles 17 to 22)	Shadow
V	Night storm	Capture the enemy HQ. Rain grounds Scouts 2 rounds in 4.	Garrison

Command Points and orders. Winning clashes earns Command Points. Spend them in battle on three orders: Intercept (2 CP, see one enemy card without them knowing), Smoke (3 CP, block an empty square for two turns) and Airdrop (4 CP, return a lost Spy, Scout or Miner to your back row).

Campaign. The war map is a seven-node graph: Coastline, then Rail yard or a Supply drop, then Night storm, Recon post or Extraction, and finally Enemy command. Survivors carry over, losses are permanent, and a defeat can be replayed from the node's starting snapshot. Supply drops give permanent perks (Night vision, Veteran officers, Signal corps). Recon posts let you peek at four enemy cards or clear a hazard. Each fight is scored out of three stars: objective secured, no officers lost, and under 15 turns.

Ranking. One Elo-style rating (start 1000, K of 32) drives seven military ranks: Rookie, Cadet, Lieutenant, Captain, Major, Colonel and General. Rank is derived from the rating and never stored on its own.

How the app flows
Boot ─► Login ─┬─► Play as Guest ─► Deploy ─► Battle ─► Debrief
               │
               └─► Sign in with Google ─► Home ─┬─► Single Player ─► Normal (doors) ─► Deploy ─► Battle
                                                │                 └► Ranked ─► on-chain match
                                                ├─► Multiplayer (muted)
                                                ├─► Campaign (map ─► briefing ─► Deploy ─► Battle)
                                                └─► Leaderboard

Guests go straight to deploy and have no rating. Signed-in players get a profile (portrait, rank, rating, history), a leaderboard position and access to Ranked.

How it works
The engine is pure TypeScript

src/game has no UI code. It is a state machine that takes moves and returns events, and the interface only renders those events. All randomness comes from a seeded generator (mulberry32), so any match can be replayed exactly from its seed. That determinism is what lets the same rules run in the browser, on the match server and in the contract.

The enemy AI (ai.ts) is information-limited: it only reasons about cards it has actually seen in the match, and its behaviour comes from data-driven weight profiles (Garrison, Fortress, Blitz, Shadow).

Commit-reveal: hidden ranks on a public chain

A blockchain cannot hold a secret, so Cipher never stores ranks in the open.

Commit. At deploy, each card is hashed with a random salt using Poseidon: hash(tile, rank, salt). The hashes are combined into one root that goes on-chain when the match starts.
Play. You play through the match server. It answers each move with the events you are allowed to see.
Reveal. When a fight needs a rank, the card's rank and salt are revealed and checked against the committed hash. Nobody can change a rank after the fact.
Settle. When the game ends, the server verifies the whole game and signs the result. One settle_match transaction records it on Starknet. Walking away mid-game calls abandon_match, which counts as a loss.

The game contract mirrors the core rules (contracts/src/rules.cairo in the contract repo). Rules that are only enforced offline for now are listed under Constants.

Sign-in and wallets

Google sign-in goes through Privy. On login the app creates an embedded wallet, signs an owner message twice and refuses to continue if the two signatures differ, because a stable signature is what gives a stable Starknet account. The result is a real Starknet account address with no seed phrase for the player.

Play is gasless. A session key signs moves and a gateway pays the fees, so there are no wallet popups mid-match. The wallet logic lives in src/wallet-sdk and src/chain.

Ratings

Ratings are written by the game contract; the app reads them, and the leaderboard, from the match server, which indexes the contract's events. Battles in all five missions, guest or signed in, are recorded on Starknet without moving rating.

All rating maths is integer-only (src/rating/elo.ts), using a lookup table for expected scores in basis points. That means the browser, the match server and a Cairo contract all produce the same number to the point.

The interface

React 18 with TypeScript in strict mode. Screens are plain components under src/ui/screens, driven by one small state spine in src/App.tsx. The table look is wood, brass and card art, with no blur or glass effects, and the layout is built for phone and desktop equally. Icons come from Game-icons.net (CC BY 3.0, see CREDITS.md). Saves live in localStorage (src/campaign/save.ts), and settings cover sound, music, theme and analytics.

A same-origin service worker caches game images between visits and refreshes older cached images in the background. The startup screen shows real asset-loading progress and skips the old fixed delay when assets are already cached.

Project layout
src/
  game/        pure engine: rules, board, AI, missions, seeded RNG, tests
  campaign/    war-map graph, supply perks, local save
  rating/      integer Elo, rank ladder, rating backends, contract calldata
  chain/       Starknet match client, session (Privy), config, identity
  wallet-sdk/  embedded wallet, session signer, key store, identity proof
  ui/          screens, HUD, components, Game-icons, theme, preload
  styles/      CSS layers (the last file, hub.css, owns login/home/doors)
  audio/       effects and music
  analytics/   Firebase and Vercel analytics events
public/assets/ card art, terrain, portraits, rank insignia, sound
docs/          RATING_CONTRACT.md
Run it
bash
npm install
npm run dev        # dev server
npm run build      # type-check, then production bundle in dist/
npm run preview    # serve the production build
npm test           # engine and rating unit tests

The output in dist/ is a static site that any host or CDN can serve. Guest, Normal and Campaign play need no backend. Sign-in, Ranked and the leaderboard need the services below.

Configuration

Copy .env.example to .env.local. Variables are read at build time.

Variable	Used for
VITE_FIREBASE_*	Firebase web config for analytics and the Firestore leaderboard
VITE_PRIVY_APP_ID	Privy app ID for Google sign-in
VITE_RPC_URL	Starknet RPC endpoint (Sepolia testnet)
VITE_GATEWAY_URL	Gasless gateway that pays fees
VITE_MATCH_URL	Match server for on-chain games
VITE_GAME_ADDRESS	Deployed game contract (a default Sepolia address is built in)

Analytics

Firebase Analytics and Vercel Web Analytics record screen views and funnel events: login, campaign opens and completions, and battle starts and results. Parameters are limited to screen, mode, mission, outcome, turns, stars and guest or account. Names and wallet addresses are never sent. Players can switch analytics off in Settings under More, and that choice is stored separately from game progress. Collection starts enabled, so add a consent gate first where your audience's laws require one.

Constants shared with the contract

Board 48 tiles (8 by 6), blocked {16, 23, 24, 31}, your zone 32 to 47 with the HQ on 40 to 47, army of 16 cards, ranks HQ 0, Spy 1, Scout 2, Miner 3, General 8, Marshal 10, and a Spy striking first beats a Marshal or General.

Enforced offline only (the contract cannot check these yet): airdrop 40 to 47, orders 2, 3 and 4 CP, and upgrades. All five missions run on-chain today, without Tactical Orders: Coastline, Rail yard (the tower and 5 Control), Enemy command (2 of 3 depots), Extraction (the first General to the line, 17 to 22) and Night storm (rain 2 rounds in 4). The campaign stays in the browser until Tactical Orders are on-chain.

Status

Playable front end with sign-in, ranked ratings and the commit-reveal match client in place. Multiplayer and tournaments are next. The rating contract is designed but not deployed.