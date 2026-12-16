# Cipher rating on-chain (prep, not deployed)

The client already settles ratings with integer-only maths (`src/rating/elo.ts`), so the contract can reproduce
every number exactly. Nothing here is compiled or deployed yet.

## What is on-chain
One `Map<ContractAddress, PlayerRating>`, where `PlayerRating = { rating: u32, wins: u32, losses: u32, draws: u32, season: u16 }`.
Rank is never stored: it is derived from `rating` with the seven thresholds (0, 800, 1000, 1200, 1400, 1600, 1800).
Starting rating is 1000 (a player with no row reads as 1000). K = 32.

## Entry point
`settle_rating(match_id: felt252, player, opponent_rating: u32, result: u8 /*0 loss,1 draw,2 win*/, before: u32, after: u32, season: u16)`
Calldata order matches `settlementCalldata()` in `src/rating/contract.ts`.

Checks, in order: the match was settled by the existing `settle_match` (so it was signed by the match server); `match_id`
has not been rated before; `before` equals the stored rating (or 1000); `after` equals the integer rule below. Then write the row
and emit `RatingUpdated { player, match_id, before, after, season }` (the leaderboard indexer and Discord bot read this event).

## Integer rule (identical to `ratingDelta` in TypeScript)
```
E_bp   = table[min(|diff|,800)/20] + (table[i+1]-table[i]) * (|diff| % 20) / 20     // diff = player - opponent
E_bp   = diff >= 0 ? E_bp : 10000 - E_bp
S_bp   = win 10000 | draw 5000 | loss 0
num    = 32 * (S_bp - E_bp)                    // signed
delta  = (num + (num >= 0 ? 5000 : -5000)) / 10000   // truncate toward zero
after  = max(0, before + delta)
```
`table` = `EXPECTED_BP_TABLE` in `src/rating/elo.ts` (42 entries, copy verbatim into a Cairo constant array).

## Order of work
1. Keep Firestore/local as the fast read model now; write the same rows the contract will hold.
2. Match server signs `{match_id, result}` already; extend its settle call to include the rating fields.
3. Add `settle_rating` to the Cipher contract, redeploy on Sepolia, index `RatingUpdated` into the leaderboard.
4. Turn the Firestore rows into a cache of chain events and remove client writes.

Note: the on-chain match board (`chain/engine.ts`, `contracts/src/rules.cairo`) still has the old four blocked tiles.
The two lakes are applied to Normal, Ranked and Challenge games; the contract needs the same change before on-chain
matches can use them.
