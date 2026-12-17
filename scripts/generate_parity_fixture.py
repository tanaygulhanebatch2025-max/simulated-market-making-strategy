"""Generate deterministic browser-vs-Python parity fixture data."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from market_making import MarketConfig, STRATEGIES, build_scenario, simulate_strategy

OUT = ROOT / "frontend" / "src" / "data" / "python-parity-fixture.json"


def main() -> None:
    config = MarketConfig(
        initial_mid=100.0,
        steps=48,
        dt=1.0,
        volatility=0.23,
        drift=0.002,
        min_mid=0.01,
        arrival_rate=1.35,
        distance_decay=1.15,
        informed_share=0.18,
        fee_per_fill=0.015,
        inventory_limit=8,
        base_half_spread=0.48,
        inventory_skew=0.13,
        risk_aversion=0.07,
    )
    scenario = build_scenario(config, seed=424242)
    expected = {}
    for strategy in STRATEGIES:
        result = simulate_strategy(config, strategy, scenario)
        expected[strategy.value] = {
            "metrics": result.metrics,
            "trace": json.loads(result.trace.to_json(orient="records", double_precision=15)),
        }

    payload = {
        "config": {
            "initialMid": config.initial_mid,
            "steps": config.steps,
            "dt": config.dt,
            "volatility": config.volatility,
            "drift": config.drift,
            "minMid": config.min_mid,
            "arrivalRate": config.arrival_rate,
            "distanceDecay": config.distance_decay,
            "informedShare": config.informed_share,
            "feePerFill": config.fee_per_fill,
            "inventoryLimit": config.inventory_limit,
            "baseHalfSpread": config.base_half_spread,
            "inventorySkew": config.inventory_skew,
            "riskAversion": config.risk_aversion,
            "regimes": [],
        },
        "scenario": {
            "seed": scenario.seed,
            "midPrices": scenario.mid_prices.tolist(),
            "bidArrivalUniforms": [row.tolist() for row in scenario.bid_arrival_uniforms],
            "askArrivalUniforms": [row.tolist() for row in scenario.ask_arrival_uniforms],
        },
        "expected": expected,
        "tolerance": 1e-9,
        "source": "Generated directly by market_making.engine.simulate_strategy",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, allow_nan=False), encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} from Python engine, seed={scenario.seed}.")


if __name__ == "__main__":
    main()
