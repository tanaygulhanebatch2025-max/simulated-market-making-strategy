"""Run the reproducible Monte Carlo experiment and generate dashboard JSON."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from market_making import MarketConfig, build_scenario, run_monte_carlo, simulate_strategy, STRATEGIES
from market_making.engine import summarize_monte_carlo

OUT = ROOT / "frontend" / "src" / "data" / "dashboard-results.json"
FULL_OUT = ROOT / "frontend" / "src" / "data" / "experiment-results.json"
SENSITIVITY_OUT = ROOT / "frontend" / "src" / "data" / "sensitivity-results.json"


def main() -> None:
    config = MarketConfig(
        initial_mid=100.0,
        steps=300,
        dt=1.0,
        volatility=0.20,
        drift=0.0,
        arrival_rate=1.5,
        distance_decay=1.25,
        informed_share=0.10,
        fee_per_fill=0.01,
        inventory_limit=10,
        base_half_spread=0.50,
        inventory_skew=0.15,
        risk_aversion=0.05,
    )
    n_runs = 1_000
    base_seed = 20261217
    results = run_monte_carlo(config, n_runs=n_runs, base_seed=base_seed)
    summary = summarize_monte_carlo(results)

    volatility_levels = (0.10, 0.20, 0.35)
    informed_levels = (0.00, 0.10, 0.25)
    condition_runs = []
    condition_summaries = []
    for volatility_index, volatility in enumerate(volatility_levels, start=1):
        volatility_seed = int(
            np.random.SeedSequence([base_seed, 1000 + volatility_index]).generate_state(
                1, dtype=np.uint32
            )[0]
        )
        for informed_share in informed_levels:
            condition_config = MarketConfig(
                initial_mid=config.initial_mid,
                steps=config.steps,
                dt=config.dt,
                volatility=volatility,
                drift=config.drift,
                min_mid=config.min_mid,
                arrival_rate=config.arrival_rate,
                distance_decay=config.distance_decay,
                informed_share=informed_share,
                fee_per_fill=config.fee_per_fill,
                inventory_limit=config.inventory_limit,
                base_half_spread=config.base_half_spread,
                inventory_skew=config.inventory_skew,
                risk_aversion=config.risk_aversion,
            )
            condition_result = run_monte_carlo(
                condition_config,
                n_runs=n_runs,
                base_seed=volatility_seed,
            )
            condition_result.insert(0, "condition", f"volatility={volatility:.2f};informed={informed_share:.2f}")
            condition_result.insert(1, "volatility", volatility)
            condition_result.insert(2, "informed_share", informed_share)
            condition_runs.append(condition_result)

            condition_summary = summarize_monte_carlo(condition_result)
            condition_summary.insert(0, "condition", f"volatility={volatility:.2f};informed={informed_share:.2f}")
            condition_summary.insert(1, "volatility", volatility)
            condition_summary.insert(2, "informed_share", informed_share)
            condition_summaries.append(condition_summary)

    all_condition_runs = pd.concat(condition_runs, ignore_index=True)
    all_condition_summary = pd.concat(condition_summaries, ignore_index=True)

    sensitivity_summaries = []
    sensitivity_runs = []
    sensitivity_cases = (
        ("adverse_selection", ("0.00", "0.10", "0.25", "0.40"), "informed_share"),
        ("fee_per_fill", ("0.000", "0.010", "0.050", "0.100"), "fee_per_fill"),
        ("volatility", ("0.10", "0.20", "0.35"), "volatility"),
        ("arrival_intensity", ("0.50", "1.50", "3.00"), "arrival_rate"),
    )
    for factor_index, (factor, level_labels, parameter_name) in enumerate(sensitivity_cases, start=1):
        for level_index, level_label in enumerate(level_labels, start=1):
            level = float(level_label)
            sensitivity_config = MarketConfig(
                initial_mid=config.initial_mid,
                steps=config.steps,
                dt=config.dt,
                volatility=level if parameter_name == "volatility" else config.volatility,
                drift=config.drift,
                min_mid=config.min_mid,
                arrival_rate=level if parameter_name == "arrival_rate" else config.arrival_rate,
                distance_decay=config.distance_decay,
                informed_share=level if parameter_name == "informed_share" else config.informed_share,
                fee_per_fill=level if parameter_name == "fee_per_fill" else config.fee_per_fill,
                inventory_limit=config.inventory_limit,
                base_half_spread=config.base_half_spread,
                inventory_skew=config.inventory_skew,
                risk_aversion=config.risk_aversion,
            )
            sensitivity_seed = int(
                np.random.SeedSequence([base_seed, 2000 + factor_index]).generate_state(
                    1, dtype=np.uint32
                )[0]
            )
            sensitivity_result = run_monte_carlo(
                sensitivity_config,
                n_runs=n_runs,
                base_seed=sensitivity_seed,
            )
            sensitivity_result.insert(0, "factor", factor)
            sensitivity_result.insert(1, "level", level)
            sensitivity_runs.append(sensitivity_result)

            sensitivity_summary = summarize_monte_carlo(sensitivity_result)
            sensitivity_summary.insert(0, "factor", factor)
            sensitivity_summary.insert(1, "level", level)
            sensitivity_summaries.append(sensitivity_summary)

    all_sensitivity_runs = pd.concat(sensitivity_runs, ignore_index=True)
    all_sensitivity_summary = pd.concat(sensitivity_summaries, ignore_index=True)

    sample_scenario = build_scenario(config, seed=7)
    sample_traces = {
        strategy.value: simulate_strategy(config, strategy, sample_scenario).trace
        for strategy in STRATEGIES
    }

    payload = {
        "label": "SIMULATED RESULTS — NOT REAL-MONEY PERFORMANCE",
        "metadata": {
            "n_runs": n_runs,
            "base_seed": base_seed,
            "sample_seed": 7,
            "dataset_type": "reproducible paired Monte Carlo experiment",
            "strategies": [strategy.value for strategy in STRATEGIES],
            "condition_count": len(volatility_levels) * len(informed_levels),
            "condition_runs_per_strategy": n_runs,
            "method": "Identical seed and exogenous scenario within each paired run; separate SeedSequence-derived seeds across independent runs and conditions.",
        },
        "config": {
            "initial_mid": config.initial_mid,
            "steps": config.steps,
            "dt": config.dt,
            "volatility": config.volatility,
            "drift": config.drift,
            "arrival_rate": config.arrival_rate,
            "distance_decay": config.distance_decay,
            "informed_share": config.informed_share,
            "fee_per_fill": config.fee_per_fill,
            "inventory_limit": config.inventory_limit,
            "base_half_spread": config.base_half_spread,
            "inventory_skew": config.inventory_skew,
            "risk_aversion": config.risk_aversion,
            "regimes": [],
        },
        "summary": json.loads(summary.to_json(orient="records", double_precision=12)),
        "runs": json.loads(results.to_json(orient="records", double_precision=12)),
        "condition_summary": json.loads(all_condition_summary.to_json(orient="records", double_precision=12)),
        "sensitivity_summary": json.loads(all_sensitivity_summary.to_json(orient="records", double_precision=12)),
        "sample_traces": {
            name: json.loads(trace.to_json(orient="records", double_precision=12))
            for name, trace in sample_traces.items()
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, allow_nan=False), encoding="utf-8")

    full_payload = {
        "label": payload["label"],
        "metadata": payload["metadata"],
        "baseline": {
            "config": payload["config"],
            "summary": payload["summary"],
            "runs": payload["runs"],
        },
        "conditions": {
            "volatility_levels": list(volatility_levels),
            "informed_share_levels": list(informed_levels),
            "summary": payload["condition_summary"],
            "runs": json.loads(all_condition_runs.to_json(orient="records", double_precision=12)),
        },
        "sample_traces": payload["sample_traces"],
    }
    FULL_OUT.parent.mkdir(parents=True, exist_ok=True)
    FULL_OUT.write_text(json.dumps(full_payload, indent=2, allow_nan=False), encoding="utf-8")

    sensitivity_payload = {
        "label": payload["label"],
        "n_runs_per_level": n_runs,
        "base_seed": base_seed,
        "method": "All strategies remain paired within each run. Each factor holds the baseline configuration except the varied parameter.",
        "summary": payload["sensitivity_summary"],
        "runs": json.loads(all_sensitivity_runs.to_json(orient="records", double_precision=12)),
    }
    SENSITIVITY_OUT.write_text(
        json.dumps(sensitivity_payload, indent=2, allow_nan=False),
        encoding="utf-8",
    )

    print(
        f"Wrote {OUT.relative_to(ROOT)} from {n_runs} baseline paired Python runs "
        f"and {len(volatility_levels) * len(informed_levels)} condition cells."
    )
    print(f"Wrote complete per-run experiment data to {FULL_OUT.relative_to(ROOT)}.")
    print(f"Baseline summary ({n_runs} runs per strategy):")
    print(summary.to_string(index=False))


if __name__ == "__main__":
    main()
