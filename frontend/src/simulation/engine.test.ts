import { describe, expect, it } from "vitest";
import fixture from "../data/python-parity-fixture.json";
import {
  calculateQuote,
  generateScenario,
  simulateAllStrategies,
  type MarketConfig,
  type MarketScenario,
  type StrategyName,
  type TraceRow,
} from "./engine";

type Fixture = {
  config: MarketConfig;
  scenario: MarketScenario;
  expected: Record<
    StrategyName,
    { metrics: Record<string, number>; trace: Array<Record<string, number | null>> }
  >;
  tolerance: number;
};

const parity = fixture as Fixture;
const strategyNames: StrategyName[] = [
  "fixed_symmetric",
  "inventory_skewed",
  "avellaneda_stoikov",
];

function expectClose(actual: number, expected: number, tolerance: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

describe("browser simulation parity with Python engine", () => {
  it("matches Python metrics and every trace field for all strategies", () => {
    const actualResults = simulateAllStrategies(parity.config, parity.scenario);

    for (const strategy of strategyNames) {
      const actual = actualResults[strategy];
      const expected = parity.expected[strategy];

      for (const [metric, expectedValue] of Object.entries(expected.metrics) as [string, number][]) {
        expectClose(
          actual.metrics[metric as keyof typeof actual.metrics] as number,
          expectedValue,
          parity.tolerance,
        );
      }

      expect(actual.trace).toHaveLength(expected.trace.length);
      for (let index = 0; index < expected.trace.length; index += 1) {
        for (const [key, expectedValue] of Object.entries(expected.trace[index]) as [string, number | null][]) {
          const actualValue = actual.trace[index][key as keyof TraceRow];
          if (expectedValue === null) {
            expect(actualValue).toBeNull();
          } else {
            expectClose(actualValue as number, expectedValue, parity.tolerance);
          }
        }
      }
    }
  });

  it("matches the Python inventory-skew quote formula", () => {
    const config = parity.config;
    const quote = calculateQuote("inventory_skewed", 100, 3, 0, config);
    expect(quote.reservationPrice).toBeCloseTo(100 - 3 * config.inventorySkew, 12);
    if (quote.bid === null || quote.ask === null) {
      throw new Error("Expected both quote sides to be active");
    }
    expect(quote.bid).toBeCloseTo(quote.reservationPrice - config.baseHalfSpread, 12);
    expect(quote.ask).toBeCloseTo(quote.reservationPrice + config.baseHalfSpread, 12);
  });

  it("generates the same browser scenario for the same seed", () => {
    const first = generateScenario(parity.config, 2026);
    const second = generateScenario(parity.config, 2026);
    expect(first).toEqual(second);
  });
});
