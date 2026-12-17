/**
 * Browser implementation of the Python market_making.engine simulation kernel.
 * Keep quote, fill, inventory, PnL and metric formulas in sync with Python.
 * The parity test runs both implementations on an identical Python-generated
 * scenario (same price path and order-arrival uniforms).
 */

export type StrategyName =
  | "fixed_symmetric"
  | "inventory_skewed"
  | "avellaneda_stoikov";

export interface MarketRegime {
  startStep: number;
  endStep: number;
  drift?: number;
  volatilityMultiplier?: number;
  jumpProbability?: number;
  jumpMean?: number;
  jumpStd?: number;
}

export interface MarketConfig {
  initialMid: number;
  steps: number;
  dt: number;
  volatility: number;
  drift: number;
  minMid: number;
  arrivalRate: number;
  distanceDecay: number;
  informedShare: number;
  feePerFill: number;
  inventoryLimit: number;
  baseHalfSpread: number;
  inventorySkew: number;
  riskAversion: number;
  regimes?: MarketRegime[];
}

export interface MarketScenario {
  seed: number;
  midPrices: number[];
  bidArrivalUniforms: number[][];
  askArrivalUniforms: number[][];
}

export interface Quote {
  bid: number | null;
  ask: number | null;
  reservationPrice: number;
  halfSpread: number;
}

export interface SimulationMetrics {
  final_pnl: number;
  spread_capture_pnl: number;
  inventory_pnl: number;
  fees: number;
  fills: number;
  candidate_order_events: number;
  market_order_arrivals_at_quote: number;
  fill_rate: number;
  quote_hit_rate: number;
  execution_rate_given_quote_hit: number;
  sharpe: number;
  max_drawdown: number;
  final_inventory: number;
  max_abs_inventory: number;
  mean_abs_inventory: number;
}

export interface TraceRow {
  step: number;
  time: number;
  mid: number;
  quote_mid: number;
  bid: number | null;
  ask: number | null;
  reservation_price: number;
  half_spread: number;
  inventory: number;
  cash: number;
  equity: number;
  pnl: number;
  spread_capture_pnl: number;
  inventory_pnl: number;
  fees: number;
  drawdown: number;
  fills_bid: number;
  fills_ask: number;
  fills: number;
  arrivals: number;
  step_pnl: number;
}

export interface SimulationResult {
  strategy: StrategyName;
  seed: number;
  metrics: SimulationMetrics;
  trace: TraceRow[];
}

export const STRATEGIES: StrategyName[] = [
  "fixed_symmetric",
  "inventory_skewed",
  "avellaneda_stoikov",
];

export const STRATEGY_LABELS: Record<StrategyName, string> = {
  fixed_symmetric: "Fixed symmetric",
  inventory_skewed: "Inventory skewed",
  avellaneda_stoikov: "Avellaneda–Stoikov",
};

export const DEFAULT_CONFIG: MarketConfig = {
  initialMid: 100,
  steps: 300,
  dt: 1,
  volatility: 0.2,
  drift: 0,
  minMid: 0.01,
  arrivalRate: 1.5,
  distanceDecay: 1.25,
  informedShare: 0.1,
  feePerFill: 0.01,
  inventoryLimit: 10,
  baseHalfSpread: 0.5,
  inventorySkew: 0.15,
  riskAversion: 0.05,
  regimes: [],
};

function activeRegime(config: MarketConfig, step: number): MarketRegime | undefined {
  return (config.regimes ?? []).find(
    (regime) => regime.startStep <= step && step < regime.endStep,
  );
}

export function calculateQuote(
  strategy: StrategyName,
  mid: number,
  inventory: number,
  step: number,
  config: MarketConfig,
): Quote {
  let reservationPrice: number;
  let halfSpread: number;

  if (strategy === "fixed_symmetric") {
    reservationPrice = mid;
    halfSpread = config.baseHalfSpread;
  } else if (strategy === "inventory_skewed") {
    reservationPrice = mid - inventory * config.inventorySkew;
    halfSpread = config.baseHalfSpread;
  } else {
    const regime = activeRegime(config, step);
    const sigma = config.volatility * (regime?.volatilityMultiplier ?? 1);
    const remainingTime = Math.max(config.steps - step, 1) * config.dt;
    const gamma = config.riskAversion;
    const k = config.distanceDecay;
    reservationPrice = mid - inventory * gamma * sigma ** 2 * remainingTime;
    halfSpread =
      0.5 * gamma * sigma ** 2 * remainingTime + Math.log1p(gamma / k) / gamma;
  }

  let bid: number | null = reservationPrice - halfSpread;
  let ask: number | null = reservationPrice + halfSpread;
  if (inventory >= config.inventoryLimit) bid = null;
  if (inventory <= -config.inventoryLimit) ask = null;

  return { bid, ask, reservationPrice, halfSpread };
}

export function fillIntensity(distance: number, config: MarketConfig): number {
  if (distance < 0) throw new Error("distance must be non-negative");
  return config.arrivalRate * Math.exp(-config.distanceDecay * distance);
}

function sideFillProbability(
  distance: number,
  side: "bid" | "ask",
  nextMidChange: number,
  config: MarketConfig,
): number {
  const informedSignal = side === "bid" ? nextMidChange < 0 : nextMidChange > 0;
  const sideWeight =
    (1 - config.informedShare) / 2 + config.informedShare * Number(informedSignal);
  return Math.exp(-config.distanceDecay * distance) * sideWeight;
}

function sharpeRatio(stepPnl: number[]): number {
  if (stepPnl.length < 2) return 0;
  const mean = stepPnl.reduce((sum, value) => sum + value, 0) / stepPnl.length;
  const squared = stepPnl.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  const standardDeviation = Math.sqrt(squared / (stepPnl.length - 1));
  if (standardDeviation <= 1e-12) return 0;
  return (mean / standardDeviation) * Math.sqrt(stepPnl.length);
}

export function simulateStrategy(
  config: MarketConfig,
  strategy: StrategyName,
  scenario: MarketScenario,
): SimulationResult {
  if (scenario.midPrices.length !== config.steps + 1) {
    throw new Error("scenario length does not match config.steps");
  }
  if (scenario.bidArrivalUniforms.length !== config.steps) {
    throw new Error("scenario bid-arrival tape has the wrong length");
  }
  if (scenario.askArrivalUniforms.length !== config.steps) {
    throw new Error("scenario ask-arrival tape has the wrong length");
  }

  let cash = 0;
  let inventory = 0;
  let spreadCapture = 0;
  let inventoryPnl = 0;
  let fees = 0;
  let totalFills = 0;
  let totalArrivals = 0;
  const candidateOrderEvents =
    scenario.bidArrivalUniforms.reduce((sum, events) => sum + events.length, 0) +
    scenario.askArrivalUniforms.reduce((sum, events) => sum + events.length, 0);
  let peakEquity = 0;
  let maxDrawdown = 0;
  let maxAbsInventory = 0;
  let inventorySumAbs = 0;
  const trace: TraceRow[] = [];
  const stepPnlValues: number[] = [];

  for (let step = 0; step < config.steps; step += 1) {
    const midBefore = scenario.midPrices[step];
    const midAfter = scenario.midPrices[step + 1];
    const nextMidChange = midAfter - midBefore;
    const quote = calculateQuote(strategy, midBefore, inventory, step, config);

    const bidDistance = quote.bid !== null ? Math.abs(midBefore - quote.bid) : 0;
    const askDistance = quote.ask !== null ? Math.abs(quote.ask - midBefore) : 0;
    const bidProbability =
      quote.bid !== null
        ? sideFillProbability(bidDistance, "bid", nextMidChange, config)
        : 0;
    const askProbability =
      quote.ask !== null
        ? sideFillProbability(askDistance, "ask", nextMidChange, config)
        : 0;

    let fillsBid = 0;
    let fillsAsk = 0;
    let arrivalsBid = 0;
    let arrivalsAsk = 0;

    for (const uniform of scenario.bidArrivalUniforms[step]) {
      if (uniform < bidProbability) {
        arrivalsBid += 1;
        if (inventory < config.inventoryLimit) {
          cash -= (quote.bid as number) + config.feePerFill;
          inventory += 1;
          spreadCapture += midBefore - (quote.bid as number);
          fees += config.feePerFill;
          fillsBid += 1;
        }
      }
    }

    for (const uniform of scenario.askArrivalUniforms[step]) {
      if (uniform < askProbability) {
        arrivalsAsk += 1;
        if (inventory > -config.inventoryLimit) {
          cash += (quote.ask as number) - config.feePerFill;
          inventory -= 1;
          spreadCapture += (quote.ask as number) - midBefore;
          fees += config.feePerFill;
          fillsAsk += 1;
        }
      }
    }

    const stepArrivals = arrivalsBid + arrivalsAsk;
    const stepFills = fillsBid + fillsAsk;
    totalArrivals += stepArrivals;
    totalFills += stepFills;

    const stepInventoryPnl = inventory * nextMidChange;
    inventoryPnl += stepInventoryPnl;
    const stepSpreadCapture =
      (fillsBid ? fillsBid * (midBefore - (quote.bid as number)) : 0) +
      (fillsAsk ? fillsAsk * ((quote.ask as number) - midBefore) : 0);
    const stepFees = stepFills * config.feePerFill;
    const stepPnl = stepSpreadCapture + stepInventoryPnl - stepFees;
    stepPnlValues.push(stepPnl);

    const equity = cash + inventory * midAfter;
    peakEquity = Math.max(peakEquity, equity);
    const drawdown = peakEquity - equity;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
    maxAbsInventory = Math.max(maxAbsInventory, Math.abs(inventory));
    inventorySumAbs += Math.abs(inventory);

    trace.push({
      step: step + 1,
      time: (step + 1) * config.dt,
      mid: midAfter,
      quote_mid: midBefore,
      bid: quote.bid,
      ask: quote.ask,
      reservation_price: quote.reservationPrice,
      half_spread: quote.halfSpread,
      inventory,
      cash,
      equity,
      pnl: equity,
      spread_capture_pnl: spreadCapture,
      inventory_pnl: inventoryPnl,
      fees,
      drawdown,
      fills_bid: fillsBid,
      fills_ask: fillsAsk,
      fills: totalFills,
      arrivals: totalArrivals,
      step_pnl: stepPnl,
    });
  }

  const finalEquity = cash + inventory * scenario.midPrices[scenario.midPrices.length - 1];
  const decomposedPnl = spreadCapture + inventoryPnl - fees;
  if (Math.abs(finalEquity - decomposedPnl) > 1e-8 + 1e-9 * Math.abs(decomposedPnl)) {
    throw new Error("PnL accounting identity failed");
  }

  const fillRate = candidateOrderEvents ? totalFills / candidateOrderEvents : 0;
  const quoteHitRate = candidateOrderEvents ? totalArrivals / candidateOrderEvents : 0;
  const executionRateGivenQuoteHit = totalArrivals ? totalFills / totalArrivals : 0;
  const metrics: SimulationMetrics = {
    final_pnl: finalEquity,
    spread_capture_pnl: spreadCapture,
    inventory_pnl: inventoryPnl,
    fees,
    fills: totalFills,
    candidate_order_events: candidateOrderEvents,
    market_order_arrivals_at_quote: totalArrivals,
    fill_rate: fillRate,
    quote_hit_rate: quoteHitRate,
    execution_rate_given_quote_hit: executionRateGivenQuoteHit,
    sharpe: sharpeRatio(stepPnlValues),
    max_drawdown: maxDrawdown,
    final_inventory: inventory,
    max_abs_inventory: maxAbsInventory,
    mean_abs_inventory: inventorySumAbs / config.steps,
  };

  return { strategy, seed: scenario.seed, metrics, trace };
}

export function simulateAllStrategies(
  config: MarketConfig,
  scenario: MarketScenario,
): Record<StrategyName, SimulationResult> {
  return {
    fixed_symmetric: simulateStrategy(config, "fixed_symmetric", scenario),
    inventory_skewed: simulateStrategy(config, "inventory_skewed", scenario),
    avellaneda_stoikov: simulateStrategy(config, "avellaneda_stoikov", scenario),
  };
}

/** Seeded browser-only scenario generation for interactive playground runs. */
export function generateScenario(config: MarketConfig, seed: number): MarketScenario {
  let state = seed >>> 0;
  const random = (): number => {
    // Mulberry32: compact deterministic PRNG for reproducible browser examples.
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (): number => {
    const u1 = Math.max(random(), Number.EPSILON);
    const u2 = random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const poisson = (lambda: number): number => {
    if (lambda <= 0) return 0;
    const threshold = Math.exp(-lambda);
    let product = 1;
    let count = 0;
    do {
      count += 1;
      product *= random();
    } while (product > threshold);
    return count - 1;
  };

  const bidArrivalUniforms: number[][] = [];
  const askArrivalUniforms: number[][] = [];
  const maxSideRate = 2 * config.arrivalRate;
  for (let step = 0; step < config.steps; step += 1) {
    bidArrivalUniforms.push(
      Array.from({ length: poisson(maxSideRate * config.dt) }, random),
    );
    askArrivalUniforms.push(
      Array.from({ length: poisson(maxSideRate * config.dt) }, random),
    );
  }

  const normalShocks = Array.from({ length: config.steps }, normal);
  const jumpDecisions = Array.from({ length: config.steps }, random);
  const jumpShocks = Array.from({ length: config.steps }, normal);
  const midPrices = Array(config.steps + 1).fill(0) as number[];
  midPrices[0] = config.initialMid;
  for (let step = 0; step < config.steps; step += 1) {
    const regime = activeRegime(config, step);
    const regimeDrift = regime?.drift ?? 0;
    const volMultiplier = regime?.volatilityMultiplier ?? 1;
    const jumpProbability = regime?.jumpProbability ?? 0;
    const jump =
      regime && jumpDecisions[step] < jumpProbability
        ? (regime.jumpMean ?? 0) + (regime.jumpStd ?? 0) * jumpShocks[step]
        : 0;
    const sigma = config.volatility * volMultiplier;
    const change =
      (config.drift + regimeDrift) * config.dt +
      sigma * Math.sqrt(config.dt) * normalShocks[step] +
      jump;
    midPrices[step + 1] = Math.max(config.minMid, midPrices[step] + change);
  }

  return { seed, midPrices, bidArrivalUniforms, askArrivalUniforms };
}
