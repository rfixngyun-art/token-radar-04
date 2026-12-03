# Token Radar — a pre-token radar that says how sure it is

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rfixngyun-art/token-radar-04/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rfixngyun-art/token-radar-04/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

Every pre-token protocol, ranked by **expected launch value** — fitted value × fitted launch odds — with a rank range and an odds range that say how sure the board is. Both halves are fitted on the snapshot's own traded protocols, and every term kept only after two blind tests.

## What the radar does

- **Coverage.** All 758 protocols in the snapshot are accounted for: 198 ranked pre-token, 144 set aside as derivatives, 128 already trading and priced, 288 live but unpriced. The 40-protocol watchlist is the floor, never the ceiling.
- **Value (radar-5).** A size curve through the 128 traded tokens: log market cap on log TVL, with one bend — the multiple flattens as protocols grow. Blind miss **x3.38 leave-one-out, x2.61 walk-forward**, against the starter's flat multiple at x5.07 and x5.29. R² 0.194.
- **Odds.** A logistic model on 442 genuine protocols: listing age, 7-day growth, category flags, chain features, age-by-growth, a missing listing date, the TVL percentile inside the protocol's own category, and one dummy per category. Held-out Brier **0.188** against a base-rate 0.250 (second split 0.205, third split 0.216).
- **Expected value.** Rank = fitted value × launch odds. Each row carries a rank range and an odds range from 100 bootstrap refits of *both* fitted halves, plus the share of refits in which it stays in the top 50.
- **Farm plans.** Every row has a ten-step plan with gas priced by its own chain, time and transactions, netted to a farm / thin / skip verdict against time at $15 an hour and a 4.5% T-bill. Each verdict is also tested at twice the gas.
- **Comparables.** Every row names the three traded tokens nearest in size from its own broad group, with their actual multiples, so the fitted value can be checked against real comps.

## The honest bit

The size curve is noisy — R² 0.194 — and the headline blind miss (x3.38) is still far from the best entries' quoted x2.34. The experiments tried to close that gap and could not: fitting on genuine protocols alone, group-specific slopes, variance-weighted fitting, a cubic term, an absolute bend, category offsets, age and growth, chain flags, a hinge at $1B TVL, nearest neighbours, robust losses and trimming were all tested on leave-one-out and walk-forward and dropped, because none of them beat the straight curve on both blind tests. The one bend is the only addition that does. The full trial log, with numbers for every dropped term, is in the dashboard's **Method & fit report** view. What did improve this build is the odds model — three new terms, each kept only after beating the previous set on both official splits — and sharper farm economics.

## How to run it

```sh
# Node 22, standard library only, no network.
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Reads `/input/snapshot.json` (or the `--input` path), writes `out/board.json`, `out/data.js`, the dashboard, screenshots, and `out/dossier.json`. The build is deterministic: two runs write identical bytes. Runtime is under a minute.

## Files

- `main.ts` — entry point: reads the snapshot, writes the board, the dashboard data, the dashboard files, the screenshots, and the dossier.
- `lib/snap.ts` — snapshot parsing: the four buckets (ranked / set-aside / live-priced / live-unpriced) and the watchlist.
- `lib/value.ts` — the size curve: the fitted-value model, the blind tests, and the dropped-term trial log.
- `lib/odds.ts` — the launch-odds model: logistic regression on age, growth, category, chains, age-by-growth, missing date, TVL percentile, and per-category dummies.
- `lib/farm.ts` — the ten-step farm plan, the per-chain gas table, the costed verdict, and the gas-doubling test.
- `lib/board.ts` — the ranking, the joint bootstrap rank ranges, the ledger, and the assembled dashboard data.
- `dashboard/` — the board (dark, sortable, filterable, CSV export, two-row compare, per-protocol detail).
- `dev/` — `verify.mjs` (a mirror of the seven sealed-gate rows), `shot.mjs` and `check-page.mjs` (headless-Chromium screenshot and page checks).
- `vendor/makefun-board.ts` — the competition kit's dossier builder, unchanged.

## How the numbers are checked

- `node dev/verify.mjs out <snapshot.json>` — re-checks the seven sealed-gate rows (dashboard files, board file, sorted by value, coverage, farm steps, screenshots, dossier matches) against a built output.
- `node dev/check-page.mjs <dashboard-url>` — loads every view in headless Chromium and reports console errors.
- The dashboard itself carries an integrity strip (board sha256, dossier size, self-check) and a **Method & fit report** view with the full trial log, the curve, the odds weights, the calibration deciles, and the gas table, so any rank can be audited from the page alone.

## Entry

Built for the [token-radar-01](https://make.fun/bounty/token-radar-01) bounty on [make.fun](https://make.fun). The submission wallet is in `.makefun/owner.json`.
