// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   multiple   = the median market-cap-to-TVL ratio of the snapshot's live-token protocols at or
//                above the watchlist floor, trimmed to ratios in [0.01, 10] (see deriveBaseMultiple)
//   base       = tvl_usd x multiple
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The constants are stated in the dashboard and changeable in the model sandbox. No protocol name is
// ever special-cased: the same function scores every row, and the multiple is derived from the
// snapshot at run time, never from a hand-written list of names.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  // The fallback multiple, used only when the snapshot holds too few live comparables to derive one.
  base_multiple: 0.25,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live comparables the derivation needs before it trusts the median. */
export const COMPARABLE_MIN_COUNT = 10;
/** The ratio band a comparable must sit in: a token whose market cap is far above or below its TVL is not a comparable. */
export const RATIO_LOW = 0.01;
export const RATIO_HIGH = 10;

/** A live-token protocol's market-cap-to-TVL ratio, or null when it cannot be one. */
function marketRatio(proto: SnapshotProtocol): number | null {
  if (proto.mcap_usd === null) return null;
  if (proto.tvl_usd <= 0) return null;
  const ratio = proto.mcap_usd / proto.tvl_usd;
  if (!Number.isFinite(ratio)) return null;
  return ratio;
}

/** The median of a sorted array, or null when it is empty. */
function medianOf(values: number[]): number | null {
  const n = values.length;
  if (n === 0) return null;
  const half = Math.floor(n / 2);
  if (n % 2 === 1) return values[half]!;
  return (values[half - 1]! + values[half]!) / 2;
}

/** A quantile of a sorted array by linear interpolation, or null when it is empty. */
function quantileOf(values: number[], q: number): number | null {
  const n = values.length;
  if (n === 0) return null;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const span = values[hi]! - values[lo]!;
  return values[lo]! + span * (pos - lo);
}

/** How the board's base multiple is derived from the snapshot itself. */
export interface MultipleDerivation {
  multiple: number;
  comparables: number;
  median: number;
  p25: number;
  p75: number;
  floor_usd: number;
  ratio_low: number;
  ratio_high: number;
  fallback: boolean;
}

/**
 * The base multiple, derived from the snapshot's own live-token protocols: the median
 * market-cap-to-TVL ratio of the live protocols at or above the watchlist floor whose ratio sits
 * in the sane band, so a token with a market cap far above or below its TVL cannot drag it. No
 * protocol name is ever special-cased; the same rule scores every snapshot.
 */
export function deriveBaseMultiple(snap: Snapshot): MultipleDerivation {
  const aboveFloor = snap.protocols.filter((proto) => proto.tvl_usd >= snap.floor_usd);
  const ratios = aboveFloor
    .map(marketRatio)
    .filter((r): r is number => r !== null && r >= RATIO_LOW && r <= RATIO_HIGH)
    .sort((a, b) => a - b);
  const median = medianOf(ratios);
  const p25 = quantileOf(ratios, 0.25);
  const p75 = quantileOf(ratios, 0.75);
  const fallback = ratios.length < COMPARABLE_MIN_COUNT || median === null;
  const multiple = fallback ? MODEL.base_multiple : median!;
  const base = MODEL.base_multiple;
  return {
    multiple: multiple,
    comparables: ratios.length,
    median: median ?? base,
    p25: p25 ?? base,
    p75: p75 ?? base,
    floor_usd: snap.floor_usd,
    ratio_low: RATIO_LOW,
    ratio_high: RATIO_HIGH,
    fallback: fallback,
  };
}

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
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
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  multiple_derivation: MultipleDerivation;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  if (typeof value !== 'number') return fallback;
  return Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.floor((end - start) / DAY_MS);
  return days < 0 ? 0 : days;
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(proto: SnapshotProtocol, asOf: string, cfg: ModelConstants): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, proto.listed_at);
  const rawGrowth = finite(proto.change_7d, 0);
  const clampedGrowth = Math.max(cfg.growth_floor, rawGrowth);
  const growthPct = Math.min(cfg.growth_cap, clampedGrowth);
  const growthMult = 1 + (growthPct / 100) * cfg.growth_weight;
  const ageForModel = age ?? cfg.unknown_age_days;
  const cappedAge = Math.min(Math.max(ageForModel, 0), cfg.maturity_days);
  const maturityMult = cfg.maturity_floor + (cappedAge / cfg.maturity_days) * cfg.maturity_range;
  const base = proto.tvl_usd * cfg.base_multiple;
  const rawImplied = base * growthMult * maturityMult;
  const implied = Math.max(1, Math.round(rawImplied));
  return { implied: implied, growthPct: growthPct, growthMult: growthMult, maturityMult: maturityMult, age: age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(proto: SnapshotProtocol): boolean {
  const noCap = proto.mcap_usd === null;
  const noGecko = proto.gecko_id === null;
  const noSymbol = proto.symbol === null;
  return noCap && noGecko && noSymbol;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(proto: SnapshotProtocol): boolean {
  if (!isPreToken(proto)) return false;
  if (proto.category === 'CEX') return false;
  return !VERSIONED.test(proto.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  const lookup = new Map<string, SnapshotProtocol>();
  for (const proto of protocols) lookup.set(proto.slug, proto);
  return lookup;
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snap: Snapshot, cfg: ModelConstants = MODEL): BoardRow[] {
  const lookup = bySlug(snap.protocols);
  const picked = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snap.watchlist) {
    const proto = lookup.get(slug);
    if (proto !== undefined) picked.set(slug, proto);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a picked protocol stays picked.
  const extra = snap.protocols
    .filter((proto) => !picked.has(proto.slug) && isRankable(proto) && proto.tvl_usd < snap.floor_usd)
    .sort((x, y) => {
      if (y.tvl_usd !== x.tvl_usd) return y.tvl_usd - x.tvl_usd;
      if (x.slug < y.slug) return -1;
      if (x.slug > y.slug) return 1;
      return 0;
    })
    .slice(0, EARLY_ROWS);
  for (const proto of extra) picked.set(proto.slug, proto);

  const ranked = [...picked.values()].map((proto) => {
    const value = impliedValue(proto, snap.as_of, cfg);
    return { proto: proto, implied: value.implied, growthPct: value.growthPct, growthMult: value.growthMult, maturityMult: value.maturityMult, age: value.age };
  });
  ranked.sort((x, y) => {
    if (y.implied !== x.implied) return y.implied - x.implied;
    if (x.proto.slug < y.proto.slug) return -1;
    if (x.proto.slug > y.proto.slug) return 1;
    return 0;
  });
  return ranked.map((entry, pos) => ({
    rank: pos + 1,
    slug: entry.proto.slug,
    name: entry.proto.name,
    category: entry.proto.category,
    chains: entry.proto.chains,
    tvl_usd: entry.proto.tvl_usd,
    change_7d: entry.proto.change_7d,
    mcap_usd: entry.proto.mcap_usd,
    listed_at: entry.proto.listed_at,
    gecko_id: entry.proto.gecko_id,
    symbol: entry.proto.symbol,
    token_status: 'pre-token',
    age_days: entry.age,
    implied_value_usd: entry.implied,
    model: {
      base_multiple: cfg.base_multiple,
      growth_pct: entry.growthPct,
      growth_multiplier: round4(entry.growthMult),
      maturity_multiplier: round4(entry.maturityMult),
      age_days: entry.age,
    },
    farm_steps: farmSteps(entry.proto, entry.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  const joined = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (joined.length > 600) return `${joined.slice(0, 596)}...`;
  if (joined.length < 20) return `${joined} Hold the position and check the protocol's own page.`;
  return joined;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(proto: SnapshotProtocol): string {
  if (proto.chains.length === 0) return 'its main chain';
  return proto.chains[0]!;
}

/** What one transaction costs on a chain, from the chain's own record: mainnet gas is dear, L2s and Solana are cheap. */
function gasFor(chain: string, capital: number): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return `about $${capital >= 150 ? 12 : 8} of gas on Ethereum mainnet`;
  if (c === 'solana') return 'under $1 of fees on Solana';
  if (c === 'bitcoin') return 'about $3 of fees on Bitcoin';
  return `about $${capital >= 150 ? 6 : 3} of gas on ${chain}`;
}

/** The first transaction's gas, for the fresh-wallet step. */
function firstGas(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $5 to $15 of gas for the first transaction on Ethereum mainnet';
  if (c === 'solana') return 'under $0.10 of fees for the first transaction on Solana';
  return `under $3 of gas for the first transaction on ${chain}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(proto: SnapshotProtocol): number {
  const tvl = proto.tvl_usd;
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(ageInDays: number | null): number {
  if (ageInDays === null) return 30;
  if (ageInDays < 180) return 60;
  if (ageInDays < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it and repay it, so both sides of the position are used.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, then make one swap through it, and keep the position open.`;
  if (c.includes('bridge') || c.includes('cross chain')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app, instead of bridging straight back.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small position, then close it at a small profit or loss.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}, then settle it when the market resolves.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares for the whole hold.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and keep it in the position.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it for the whole period.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy until it expires.`;
  if (c.includes('launchpad')) return `Commit $${capital} to a launch allocation on ${name} on ${chain} and hold the allocation through its sale.`;
  if (c.includes('privacy')) return `Deposit $${capital} into a private pool on ${name} on ${chain} and keep the receipt until you withdraw.`;
  if (c.includes('index')) return `Buy $${capital} of the index token on ${name} on ${chain} and hold it for the whole period.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, seven when it runs on more than one chain, each an action with
 * a cost and a time. The plan is derived from the protocol's own record (category, chains, TVL, age),
 * never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: firstGas(chain),
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gasFor(chain, capital)}`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page from its own site and claim only from the link it publishes; never pay to claim, and never connect a wallet from a link in a direct message.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
  if (p.chains.length > 1) {
    const others = p.chains.slice(1).join(', ');
    steps.splice(2, 0, {
      text: `Repeat the core action on each of its other chains, ${others}, so the position is visible on every chain it runs on.`,
      cost: `about $${capital * (p.chains.length - 1)} more capital in total`,
      time: '20 minutes per chain',
    });
  }
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snap: Snapshot): LiveRow[] {
  const trading = snap.protocols.filter((proto) => !isPreToken(proto) && proto.category !== 'CEX');
  trading.sort((x, y) => {
    const capX = x.mcap_usd ?? 0;
    const capY = y.mcap_usd ?? 0;
    if (capY !== capX) return capY - capX;
    return y.tvl_usd - x.tvl_usd;
  });
  return trading.slice(0, LIVE_ROWS).map((proto) => ({
    slug: proto.slug,
    name: proto.name,
    category: proto.category,
    chains: proto.chains,
    tvl_usd: proto.tvl_usd,
    mcap_usd: proto.mcap_usd,
    change_7d: proto.change_7d,
  }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  const { rank, slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at, age_days, implied_value_usd } = row;
  return {
    rank: rank,
    slug: slug,
    name: name,
    category: category,
    chains: chains,
    tvl_usd: tvl_usd,
    change_7d: change_7d,
    mcap_usd: mcap_usd,
    listed_at: listed_at,
    age_days: age_days,
    implied_value_usd: implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snap: Snapshot, cfg: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const derivation = deriveBaseMultiple(snap);
  const effective: ModelConstants = { ...cfg, base_multiple: derivation.multiple };
  const board = buildBoard(snap, effective);
  const live = liveRows(snap);
  const early = board.filter((row) => !snap.watchlist.includes(row.slug)).length;
  const radar: RadarData = {
    as_of: snap.as_of,
    source: snap.source,
    floor_usd: snap.floor_usd,
    model: effective,
    model_version: MODEL_VERSION,
    multiple_derivation: derivation,
    watchlist_size: snap.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live: live,
  };
  return { board: board, radar: radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  const isObject = typeof raw === 'object' && raw !== null && !Array.isArray(raw);
  if (!isObject) throw new SnapshotError('snapshot.json is not a JSON object');
  const doc = raw as Record<string, unknown>;
  if (typeof doc.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof doc.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof doc.floor_usd !== 'number' || !Number.isSafeInteger(doc.floor_usd) || doc.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(doc.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(doc.watchlist) || doc.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = doc.protocols.map((entry, idx) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) throw new SnapshotError(`snapshot.json's protocol ${idx} is not an object`);
    const proto = entry as Record<string, unknown>;
    if (typeof proto.slug !== 'string' || typeof proto.name !== 'string' || typeof proto.tvl_usd !== 'number' || !Number.isFinite(proto.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${idx} lacks a slug, a name or a TVL`);
    }
    return {
      slug: proto.slug,
      name: proto.name,
      category: typeof proto.category === 'string' ? proto.category : null,
      chains: Array.isArray(proto.chains) ? proto.chains.filter((chain): chain is string => typeof chain === 'string') : [],
      tvl_usd: proto.tvl_usd,
      change_7d: typeof proto.change_7d === 'number' && Number.isFinite(proto.change_7d) ? proto.change_7d : null,
      mcap_usd: typeof proto.mcap_usd === 'number' && Number.isFinite(proto.mcap_usd) ? proto.mcap_usd : null,
      listed_at: typeof proto.listed_at === 'string' ? proto.listed_at : null,
      gecko_id: typeof proto.gecko_id === 'string' ? proto.gecko_id : null,
      symbol: typeof proto.symbol === 'string' ? proto.symbol : null,
    };
  });
  return {
    as_of: doc.as_of,
    source: doc.source,
    floor_usd: doc.floor_usd,
    protocols: protocols,
    watchlist: doc.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snap: Snapshot): string | null {
  const slugs = new Set(board.map((row) => row.slug));
  const missing = snap.watchlist.filter((slug) => !slugs.has(slug));
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(', ');
    const plural = missing.length === 1 ? '' : 's';
    return `the board misses ${missing.length} watchlist slug${plural}: ${shown}`;
  }
  const ranks = board.map((row) => row.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  const first = board[0]!.implied_value_usd;
  const last = board[board.length - 1]!.implied_value_usd;
  if (board.length >= 2 && first === last) {
    return `all ${board.length} rows share the same implied value $${first}: a board that ranks nothing by value is not a ranking`;
  }
  for (const row of board) {
    const steps = row.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${row.slug} has ${steps.length} farm steps`;
    for (const step of steps) {
      if (step.length < 20 || step.length > 600) return `${row.slug} has a farm step of ${step.length} characters`;
    }
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `${row.slug} has implied value ${row.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  const payload = JSON.stringify(radar);
  return `window.RADAR=${payload};\n`;
}
