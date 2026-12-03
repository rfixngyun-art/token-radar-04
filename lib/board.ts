// radar-5: the board, the ledger, and the dashboard's data.
//
// Every rankable pre-token protocol is scored by expected launch value —
// fitted value times launch odds — and ranked. The ledger accounts for all
// 758 protocols in one of four lanes. A seeded bootstrap over both fitted
// halves — the traded tokens behind the size curve and the genuine protocols
// behind the launch odds — puts a rank range and an odds range on every row,
// plus the share of refits in which the row stays in the top 50, so the
// board says how sure it is, not just where a protocol sits. The dashboard's
// data carries the whole fit report with it: the value tests, the odds tests,
// the dropped terms, the calibration deciles and the economics, so a reader
// can audit a rank from the page alone.

import { canRank, daysListed, isSetAside, log10, median, recordsToken, setAsideWhy, usd, type Proto, type Snapshot } from './snap.ts';
import { curveDollars, fitCurve, groupOf, judgeValue, valuePool, type ValueFit } from './value.ts';
import {
  allCategories,
  categoryTvls,
  judgeOdds,
  launchOdds,
  oddsFeatures,
  oddsPool,
  oddsWeightNames,
  recalibrate,
  trainLogit,
  type OddsFit,
} from './odds.ts';
import { FARM, gasOn, judgePlan, renderStep, verdictFrom, type FarmStep, type FarmVerdict } from './farm.ts';

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  launch_odds: number;
  rank_lo: number;
  rank_hi: number;
  odds_lo: number;
  odds_hi: number;
  top50_stability: number;
  gas_stable: boolean;
  model: {
    curve_intercept: number;
    curve_slope: number;
    curve_bend: number;
    fitted_value_usd: number;
    launch_odds: number;
    expected_value_usd: number;
    age_days: number | null;
    growth_pct: number | null;
    tvl_double_usd: number;
    tvl_half_usd: number;
  };
  farm_steps: string[];
  farm: FarmVerdict;
  peers: { slug: string; name: string; tvl_usd: number; mcap_usd: number; multiple: number; same_group: boolean }[];
  explain: string;
}

/** One row of the dashboard's data: the board row in compact form. */
export interface DataRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  fitted_value_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  rank_lo: number;
  rank_hi: number;
  odds_lo: number;
  odds_hi: number;
  top50_stability: number;
  gas_stable: boolean;
  verdict: 'farm' | 'thin' | 'skip';
  net_usd: number;
  net_per_hour_usd: number;
  tvl_double_usd: number;
  tvl_half_usd: number;
  farm: {
    steps: FarmStep[];
    capital_usd: number;
    hold_days: number;
    gas_usd: number;
    time_minutes: number;
    tx_count: number;
    expected_airdrop_usd: number;
    time_cost_usd: number;
    tbill_usd: number;
  };
  peers: { slug: string; name: string; tvl_usd: number; mcap_usd: number; multiple: number; same_group: boolean }[];
  explain: string;
}

/** One ledger entry: every protocol in the snapshot, in its lane. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  lane: 'ranked' | 'set-aside' | 'live-priced' | 'live-unpriced';
  note: string;
  tvl_usd: number;
  mcap_usd: number | null;
  multiple: number | null;
  rank: number | null;
}

/** One live-token protocol for the dashboard's live view. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

/** One calibration decile: mean predicted odds against the actual token rate. */
export interface CalibrationRow {
  decile: number;
  mean_pred: number;
  actual: number;
  n: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  curve: { intercept: number; slope: number; bend: number };
  odds: {
    weights: { name: string; weight: number }[];
    features: string[];
    fallback_age: number;
    brier_held_out: number;
    brier_base: number;
    brier_split_b: number;
    brier_split_c: number;
  };
  value_tests: {
    loo: number;
    walk_forward: number;
    cv5: number;
    expanding_wf: number;
    r2: number;
    starter_loo: number;
    starter_walk_forward: number;
    terms: { term: string; loo: number; walk_forward: number; cv5: number; kept: boolean; why: string }[];
  };
  odds_tests: { label: string; brier_a: number; brier_b: number; brier_c: number; base_a: number; base_b: number; base_c: number; kept: boolean; note: string }[];
  odds_calibration: CalibrationRow[];
  economics: { farmer_allocation: number; assumed_wallets: number; time_value_usd_per_hour: number; tbill_rate: number };
  gas_table: { chain: string; gas_usd: number }[];
  gas_change: { rows_cheaper: number; verdict_flips: number; verdicts_stable_at_double_gas: number };
  counts: { protocols: number; watchlist: number; board: number; ranked: number; set_aside: number; live_priced: number; live_unpriced: number; genuine: number };
  verdict_counts: { farm: number; thin: number; skip: number };
  rows: DataRow[];
  ledger: LedgerRow[];
  live: LiveRow[];
  fit_notes: string[];
  board_sha256: string;
  dossier_bytes: number;
}

/** The gas a transaction cost on a chain under the previous build's flat table. */
export function gasOnOld(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'bitcoin' || c === 'bittensor') return 2;
  return 1;
}

/**
 * The three traded tokens nearest in size to a protocol, preferring the
 * protocol's own broad group: a comparable from the same line of business
 * says more about a launch multiple than the nearest token of any kind.
 */
export function nearestPeers(doc: Snapshot, p: Proto): { slug: string; name: string; tvl_usd: number; mcap_usd: number; multiple: number; same_group: boolean }[] {
  const pool = valuePool(doc);
  const target = log10(p.tvl);
  const group = groupOf(p);
  return pool
    .map((q) => ({ q, same: groupOf(q) === group, d: Math.abs(log10(q.tvl) - target) }))
    .sort((a, b) => Number(a.same) - Number(b.same) || a.d - b.d || (a.q.slug < b.q.slug ? -1 : 1))
    .slice(0, 3)
    .map(({ q, same }) => ({
      slug: q.slug,
      name: q.name,
      tvl_usd: q.tvl,
      mcap_usd: q.mcap!,
      multiple: Math.round((q.mcap! / q.tvl) * 1e4) / 1e4,
      same_group: same,
    }));
}

/** One sentence saying why a row ranks where it does, from its own numbers. */
export function explainRow(
  p: Proto,
  fitted: number,
  odds: number,
  expected: number,
  verdict: FarmVerdict,
  age: number | null,
  rankLo: number,
  rankHi: number,
  top50: number,
): string {
  const agePart = age === null ? 'no listing date on record' : `${age} days since listing`;
  return (
    `${p.name} is worth ${usd(expected)} expected: a ${usd(fitted)} fitted value at ${odds.toFixed(2)} launch odds. ` +
    `The fitted value comes from the size curve on ${usd(p.tvl)} TVL; the odds from ${agePart}, ` +
    `${p.change7d === null ? 'no 7-day change reported' : `${p.change7d.toFixed(1)}% 7-day change`} and its category and chains. ` +
    `Farm verdict ${verdict.verdict}: an expected airdrop of ${usd(verdict.expectedAirdropUsd)} against ` +
    `${usd(verdict.gasUsd)} gas and ${usd(verdict.timeCostUsd)} of time, net ${usd(verdict.netUsd)}. ` +
    `Across 100 refits of both fitted halves the rank sits between ${rankLo} and ${rankHi}, and the row stays in the top 50 in ${Math.round(top50 * 100)}% of refits.`
  );
}

/** A seeded generator, so the bootstrap is the same on every run. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 10th and 90th percentiles of a list of numbers. */
function p10p90(values: number[]): { lo: number; hi: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.floor(q * (sorted.length - 1))]!;
  return { lo: at(0.1), hi: at(0.9) };
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

/** A short logistic fit for a bootstrap resample: fewer steps, same shape. */
function trainLogitShort(vectors: number[][], labels: number[], steps: number): number[] {
  const k = vectors[0]!.length;
  const w = new Array<number>(k).fill(0);
  const n = vectors.length;
  const step = 0.05 / n;
  for (let iter = 0; iter < steps; iter++) {
    const preds = vectors.map((v) => sigmoid(v.reduce((s, x, j) => s + x * w[j]!, 0)));
    const grad = new Array<number>(k).fill(0);
    for (let i = 0; i < n; i++) {
      const err = preds[i]! - labels[i]!;
      const v = vectors[i]!;
      for (let j = 0; j < k; j++) grad[j]! += err * v[j]!;
    }
    for (let j = 0; j < k; j++) w[j]! -= step * grad[j]!;
  }
  return w;
}

/**
 * Rank ranges from a bootstrap over both fitted halves: refit the size curve
 * on 100 resamples of the traded tokens and the launch odds on 100 resamples
 * of the genuine protocols, re-rank the board each time, and take the 10th
 * and 90th percentile of each row's rank and odds, plus the share of refits
 * in which the row stays in the top 50. The earlier build held the odds
 * fixed; both halves wobble, so both are resampled here.
 */
export function rankRanges(
  doc: Snapshot,
  scored: { p: Proto; fitted: number; odd: number; expected: number }[],
  odds: OddsFit,
): Map<string, { lo: number; hi: number; oddsLo: number; oddsHi: number; top50: number }> {
  const valuePoolAll = valuePool(doc);
  const oddsPoolAll = oddsPool(doc);
  const rand = seeded(20261203);
  const ranks = new Map<string, number[]>();
  const oddsSeen = new Map<string, number[]>();
  for (const s of scored) {
    ranks.set(s.p.slug, []);
    oddsSeen.set(s.p.slug, []);
  }
  const byCategoryFull = categoryTvls(oddsPoolAll);
  const categories = allCategories(oddsPoolAll);
  for (let b = 0; b < 100; b++) {
    const valueSample: Proto[] = [];
    for (let i = 0; i < valuePoolAll.length; i++) valueSample.push(valuePoolAll[Math.floor(rand() * valuePoolAll.length)]!);
    const bootCurve = fitCurve(valueSample);
    const oddsSample: Proto[] = [];
    for (let i = 0; i < oddsPoolAll.length; i++) oddsSample.push(oddsPoolAll[Math.floor(rand() * oddsPoolAll.length)]!);
    const sampleByCategory = categoryTvls(oddsSample);
    const sampleX = oddsSample.map((p) => oddsFeatures(doc, p, odds.features, odds.fbAge, sampleByCategory, categories));
    const sampleY = oddsSample.map((p) => (recordsToken(p) ? 1 : 0));
    const bootW = trainLogitShort(sampleX, sampleY, 1200);
    const sampleRate = sampleY.reduce((a, y) => a + y, 0) / sampleY.length;
    recalibrate(bootW, sampleX, sampleRate);
    const order = scored
      .map((s) => {
        const bootFitted = curveDollars(bootCurve, s.p.tvl);
        const v = oddsFeatures(doc, s.p, odds.features, odds.fbAge, byCategoryFull, categories);
        const raw = sigmoid(v.reduce((sum, x, j) => sum + x * bootW[j]!, 0));
        const bootOdd = Math.max(0.01, Math.min(0.99, raw));
        oddsSeen.get(s.p.slug)!.push(bootOdd);
        return { slug: s.p.slug, expected: Math.max(1, Math.round(bootFitted * bootOdd)) };
      })
      .sort((a, b2) => b2.expected - a.expected || (a.slug < b2.slug ? -1 : 1));
    order.forEach((o, i) => ranks.get(o.slug)!.push(i + 1));
  }
  const out = new Map<string, { lo: number; hi: number; oddsLo: number; oddsHi: number; top50: number }>();
  for (const [slug, rs] of ranks) {
    const range = p10p90(rs);
    const oRange = p10p90(oddsSeen.get(slug)!);
    const top50 = rs.filter((r) => r <= 50).length / rs.length;
    out.set(slug, { lo: range.lo, hi: range.hi, oddsLo: Math.round(oRange.lo * 100) / 100, oddsHi: Math.round(oRange.hi * 100) / 100, top50: Math.round(top50 * 100) / 100 });
  }
  return out;
}

/** The ranked board: every rankable pre-token protocol, by expected launch value. */
export function scoreBoard(
  doc: Snapshot,
  value: ValueFit,
  odds: OddsFit,
): { board: BoardRow[]; plans: Map<string, FarmStep[]>; gasFlips: number; gasStableRows: number } {
  const byCategory = categoryTvls(oddsPool(doc));
  const rankable = doc.protocols.filter(canRank);
  const scored = rankable.map((p) => {
    const age = daysListed(doc.asOf, p.listedAt);
    const fitted = curveDollars(value.curve, p.tvl);
    const odd = launchOdds(doc, odds, p, byCategory);
    const expected = Math.max(1, Math.round(fitted * odd));
    return { p, age, fitted, odd, expected };
  });
  const ranges = rankRanges(doc, scored, odds);
  const plans = new Map<string, FarmStep[]>();
  let gasFlips = 0;
  let gasStableRows = 0;
  scored.sort((a, b) => b.expected - a.expected || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board = scored.map((s, i) => {
    const { plan, verdict } = judgePlan(doc, s.p, s.fitted, s.odd);
    plans.set(s.p.slug, plan);
    const range = ranges.get(s.p.slug)!;
    // The verdict under the previous build's flat gas table, for the report:
    // how many rows the per-chain gas actually moves.
    const oldGasUsd = 6 * gasOnOld(s.p.chains.length > 0 ? s.p.chains[0]! : '');
    const oldVerdict = verdictFrom(s.fitted, s.odd, verdict.capitalUsd, verdict.holdDays, oldGasUsd, verdict.timeMinutes, verdict.txCount);
    if (oldVerdict.verdict !== verdict.verdict) gasFlips++;
    // The verdict at twice the gas: does it survive a gas spike?
    const doubleVerdict = judgePlan(doc, s.p, s.fitted, s.odd, 2).verdict;
    const gasStable = doubleVerdict.verdict === verdict.verdict;
    if (gasStable) gasStableRows++;
    // Round the money once, here, so the stored sentence, the stored farm
    // block and the dashboard's recomputation all read the same numbers.
    const v: FarmVerdict = {
      ...verdict,
      expectedAirdropUsd: Math.round(verdict.expectedAirdropUsd * 100) / 100,
      timeCostUsd: Math.round(verdict.timeCostUsd * 100) / 100,
      tbillUsd: Math.round(verdict.tbillUsd * 100) / 100,
      netUsd: Math.round(verdict.netUsd),
      netPerHourUsd: Math.round(verdict.netPerHourUsd * 100) / 100,
    };
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl,
      change_7d: s.p.change7d,
      mcap_usd: s.p.mcap,
      listed_at: s.p.listedAt,
      gecko_id: s.p.gecko,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.expected,
      fitted_value_usd: s.fitted,
      launch_odds: s.odd,
      rank_lo: range.lo,
      rank_hi: range.hi,
      odds_lo: range.oddsLo,
      odds_hi: range.oddsHi,
      top50_stability: range.top50,
      gas_stable: gasStable,
      model: {
        curve_intercept: Math.round(value.curve.intercept * 1e4) / 1e4,
        curve_slope: Math.round(value.curve.slope * 1e4) / 1e4,
        curve_bend: Math.round(value.curve.bend * 1e4) / 1e4,
        fitted_value_usd: s.fitted,
        launch_odds: Math.round(s.odd * 100) / 100,
        expected_value_usd: s.expected,
        age_days: s.age,
        growth_pct: s.p.change7d,
        tvl_double_usd: curveDollars(value.curve, s.p.tvl * 2),
        tvl_half_usd: curveDollars(value.curve, s.p.tvl / 2),
      },
      farm_steps: plan.map(renderStep),
      farm: v,
      peers: nearestPeers(doc, s.p),
      explain: explainRow(s.p, s.fitted, s.odd, s.expected, v, s.age, range.lo, range.hi, range.top50),
    };
  });
  return { board, plans, gasFlips, gasStableRows };
}

/** The ledger: all 758 protocols, each in one named lane with its reason. */
export function ledgerOf(doc: Snapshot, board: BoardRow[]): LedgerRow[] {
  const rankOf = new Map(board.map((r) => [r.slug, r.rank]));
  const entries: LedgerRow[] = [];
  for (const p of doc.protocols) {
    if (rankOf.has(p.slug)) {
      entries.push({ slug: p.slug, name: p.name, category: p.category, lane: 'ranked', note: `ranked #${rankOf.get(p.slug)} by expected launch value`, tvl_usd: p.tvl, mcap_usd: p.mcap, multiple: null, rank: rankOf.get(p.slug)! });
    } else if (!recordsToken(p)) {
      entries.push({ slug: p.slug, name: p.name, category: p.category, lane: 'set-aside', note: `pre-token but set aside: ${setAsideWhy(p) ?? 'not rankable'}`, tvl_usd: p.tvl, mcap_usd: p.mcap, multiple: null, rank: null });
    } else if (p.mcap !== null && p.mcap > 0 && p.tvl > 0) {
      entries.push({ slug: p.slug, name: p.name, category: p.category, lane: 'live-priced', note: 'already trading, priced by the market', tvl_usd: p.tvl, mcap_usd: p.mcap, multiple: Math.round((p.mcap / p.tvl) * 1e4) / 1e4, rank: null });
    } else {
      entries.push({ slug: p.slug, name: p.name, category: p.category, lane: 'live-unpriced', note: 'already trading, no market cap recorded', tvl_usd: p.tvl, mcap_usd: p.mcap, multiple: null, rank: null });
    }
  }
  return entries;
}

/** The priced live tokens, by market cap, for the dashboard's live view. */
export function liveOf(doc: Snapshot): LiveRow[] {
  return doc.protocols
    .filter((p) => recordsToken(p) && p.mcap !== null && p.mcap > 0 && p.tvl > 0)
    .sort((a, b) => b.mcap! - a.mcap! || b.tvl - a.tvl)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl, mcap_usd: p.mcap!, multiple: Math.round((p.mcap! / p.tvl) * 1e4) / 1e4 }));
}

/** The odds model's calibration deciles on the pool it was fitted on, in-sample. */
export function calibrationOf(doc: Snapshot, odds: OddsFit): CalibrationRow[] {
  const pool = oddsPool(doc);
  const byCategory = categoryTvls(pool);
  const scored = pool
    .map((p) => ({ pr: launchOdds(doc, odds, p, byCategory), y: recordsToken(p) ? 1 : 0 }))
    .sort((a, b) => a.pr - b.pr);
  const out: CalibrationRow[] = [];
  for (let d = 0; d < 10; d++) {
    const g = scored.slice(Math.floor((scored.length * d) / 10), Math.floor((scored.length * (d + 1)) / 10));
    out.push({
      decile: d,
      mean_pred: Math.round((g.reduce((s, o) => s + o.pr, 0) / g.length) * 1000) / 1000,
      actual: Math.round((g.reduce((s, o) => s + o.y, 0) / g.length) * 1000) / 1000,
      n: g.length,
    });
  }
  return out;
}

/** The dashboard's data, from the snapshot and the fitted models. */
export function buildData(doc: Snapshot): { board: BoardRow[]; data: RadarData } {
  const value = judgeValue(doc);
  const odds = judgeOdds(doc);
  const { board, plans, gasFlips, gasStableRows } = scoreBoard(doc, value, odds);
  const ledger = ledgerOf(doc, board);
  const live = liveOf(doc);
  const calibration = calibrationOf(doc, odds);
  const verdictCounts = { farm: 0, thin: 0, skip: 0 };
  for (const r of board) verdictCounts[r.farm.verdict]++;
  const laneCounts = { ranked: 0, 'set-aside': 0, 'live-priced': 0, 'live-unpriced': 0 };
  for (const e of ledger) laneCounts[e.lane]++;
  const rowsCheaper = board.filter((r) => {
    const chain = r.chains.length > 0 ? r.chains[0]! : '';
    return gasOn(chain) < gasOnOld(chain);
  }).length;
  const data: RadarData = {
    as_of: doc.asOf,
    source: doc.source,
    floor_usd: doc.floorUsd,
    model_version: FARM.modelVersion,
    curve: { intercept: value.curve.intercept, slope: value.curve.slope, bend: value.curve.bend },
    odds: {
      weights: oddsWeightNames(odds),
      features: odds.features,
      fallback_age: odds.fbAge,
      brier_held_out: Math.round(odds.brierHeldOut * 1e4) / 1e4,
      brier_base: Math.round(odds.brierBase * 1e4) / 1e4,
      brier_split_b: Math.round(odds.brierSplitB * 1e4) / 1e4,
      brier_split_c: Math.round(odds.brierSplitC * 1e4) / 1e4,
    },
    value_tests: {
      loo: Math.round(value.loo * 100) / 100,
      walk_forward: Math.round(value.walkForward * 100) / 100,
      cv5: Math.round(value.cv5 * 100) / 100,
      expanding_wf: Math.round(value.expandingWf * 100) / 100,
      r2: Math.round(value.r2 * 1e3) / 1e3,
      starter_loo: Math.round(value.starter.loo * 100) / 100,
      starter_walk_forward: Math.round(value.starter.walkForward * 100) / 100,
      terms: value.terms.map((t) => ({ term: t.term, loo: Math.round(t.loo * 100) / 100, walk_forward: Math.round(t.walkForward * 100) / 100, cv5: Math.round(t.cv5 * 100) / 100, kept: t.kept, why: t.why })),
    },
    odds_tests: odds.reports.map((v) => ({
      label: v.label,
      brier_a: Math.round(v.brierA * 1e4) / 1e4,
      brier_b: Math.round(v.brierB * 1e4) / 1e4,
      brier_c: Math.round(v.brierC * 1e4) / 1e4,
      base_a: Math.round(v.baseA * 1e4) / 1e4,
      base_b: Math.round(v.baseB * 1e4) / 1e4,
      base_c: Math.round(v.baseC * 1e4) / 1e4,
      kept: v.kept,
      note: v.note,
    })),
    odds_calibration: calibration,
    economics: { farmer_allocation: FARM.farmerAllocation, assumed_wallets: FARM.assumedWallets, time_value_usd_per_hour: FARM.timeValueUsdPerHour, tbill_rate: FARM.tbillRate },
    gas_table: [
      { chain: 'Ethereum', gas_usd: 8 },
      { chain: 'Bitcoin / Bittensor', gas_usd: 2 },
      { chain: 'Other chains', gas_usd: 1 },
      { chain: 'Binance (BSC)', gas_usd: 0.15 },
      { chain: 'Arbitrum, Base, Optimism, Polygon, Blast, Mode, zkSync, Scroll, Linea, Mantle', gas_usd: 0.2 },
      { chain: 'Solana', gas_usd: 0.05 },
    ],
    gas_change: { rows_cheaper: rowsCheaper, verdict_flips: gasFlips, verdicts_stable_at_double_gas: gasStableRows },
    counts: {
      protocols: doc.protocols.length,
      watchlist: doc.watchlist.length,
      board: board.length,
      ranked: laneCounts.ranked,
      set_aside: laneCounts['set-aside'],
      live_priced: laneCounts['live-priced'],
      live_unpriced: laneCounts['live-unpriced'],
      genuine: oddsPool(doc).length,
    },
    verdict_counts: verdictCounts,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      fitted_value_usd: r.fitted_value_usd,
      launch_odds: r.launch_odds,
      expected_value_usd: r.implied_value_usd,
      rank_lo: r.rank_lo,
      rank_hi: r.rank_hi,
      odds_lo: r.odds_lo,
      odds_hi: r.odds_hi,
      top50_stability: r.top50_stability,
      gas_stable: r.gas_stable,
      verdict: r.farm.verdict,
      net_usd: Math.round(r.farm.netUsd),
      net_per_hour_usd: Math.round(r.farm.netPerHourUsd * 100) / 100,
      tvl_double_usd: r.model.tvl_double_usd,
      tvl_half_usd: r.model.tvl_half_usd,
      farm: {
        steps: (plans.get(r.slug) ?? []).map((l) => ({ day: l.day, text: l.text, spendUsd: l.spendUsd, minutes: l.minutes, tx: l.tx })),
        capital_usd: r.farm.capitalUsd,
        hold_days: r.farm.holdDays,
        gas_usd: r.farm.gasUsd,
        time_minutes: r.farm.timeMinutes,
        tx_count: r.farm.txCount,
        expected_airdrop_usd: Math.round(r.farm.expectedAirdropUsd * 100) / 100,
        time_cost_usd: Math.round(r.farm.timeCostUsd * 100) / 100,
        tbill_usd: Math.round(r.farm.tbillUsd * 100) / 100,
      },
      peers: r.peers,
      explain: r.explain,
    })),
    ledger,
    live,
    fit_notes: [
      `The size curve is fitted on ${value.poolSize} traded tokens: log10(market cap) = ${value.curve.intercept.toFixed(4)} + ${value.curve.slope.toFixed(4)} x log10(TVL) + ${value.curve.bend.toFixed(4)} x (log10(TVL) - 7.5)^2.`,
      `Blind miss x${value.loo.toFixed(2)} leave-one-out and x${value.walkForward.toFixed(2)} walk-forward, against the starter's flat median multiple at x${value.starter.loo.toFixed(2)} and x${value.starter.walkForward.toFixed(2)}; five-fold x${value.cv5.toFixed(2)}, expanding walk-forward x${value.expandingWf.toFixed(2)}.`,
      `Launch odds are fitted on ${oddsPool(doc).length} genuine protocols (not a derivative of a traded token): held-out Brier ${odds.brierHeldOut.toFixed(3)} against a base-rate ${odds.brierBase.toFixed(3)} (second split ${odds.brierSplitB.toFixed(3)}, third split ${odds.brierSplitC.toFixed(3)}). Three new terms joined the odds this build: a missing listing date, the TVL percentile inside the protocol's own category, and one dummy per category — each kept only after beating the previous set on both official splits.`,
      `Every value term that did not beat the size curve on both blind tests was dropped; every odds set that did not beat the base rate on both official splits was dropped. The dropped terms are listed with their numbers in the fit report.`,
      `Rank ranges come from 100 seeded bootstrap refits of BOTH fitted halves — the size curve and the launch odds — so the range carries the wobble of each half. A row's range is where its rank sits in 80% of refits; top-50 stability is the share of refits in which it stays in the top 50.`,
      `Gas is priced per chain (Ethereum $8, L2s $0.20, Solana $0.05, BSC $0.15, other chains $1): ${rowsCheaper} rows run cheaper than under the old flat table, and ${gasFlips} rows change verdict because of it. ${gasStableRows} of ${board.length} verdicts survive gas doubling.`,
    ],
    board_sha256: '',
    dossier_bytes: 0,
  };
  return { board, data };
}

/** The dashboard's data as one script: no fetch, no network. */
export function dataScript(data: RadarData): string {
  return `window.RADAR5=${JSON.stringify(data)};\n`;
}

/** The gate's own shape, checked before anything is written: null when the board passes. */
export function boardProblem(board: BoardRow[], doc: Snapshot): string | null {
  if (board.length < 100) return `board holds ${board.length} rows, fewer than 100`;
  const seen = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `row ${r.slug} has rank ${r.rank}, expected ${i + 1}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${r.slug} is worth more than the row above it`;
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
    if (!doc.protocols.some((p) => p.slug === r.slug)) return `invented slug ${r.slug}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `row ${r.slug} has a bad implied value`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `row ${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `row ${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  const missing = doc.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `watchlist slugs missing from the board: ${missing.slice(0, 5).join(', ')}`;
  if (board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row is worth the same: not a ranking';
  return null;
}
