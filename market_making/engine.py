"""A small, reproducible market-making simulator.

The simulator is deliberately event-based and uses an exogenous mid-price path.
It is intended for learning and strategy comparison, not execution or trading.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
import json
import math
from pathlib import Path
from typing import Iterable, Mapping, Sequence

import numpy as np
import pandas as pd


class StrategyName(str, Enum):
    FIXED = "fixed_symmetric"
    INVENTORY_SKEWED = "inventory_skewed"
    AVELLANEDA_STOIKOV = "avellaneda_stoikov"


@dataclass(frozen=True)
class MarketRegime:
    """A temporary market regime active on [start_step, end_step).

    Regime drift is added to the base drift. Volatility is multiplied by
    ``volatility_multiplier``. A jump is sampled with the stated probability
    on each step inside the regime.
    """

    start_step: int
    end_step: int
    drift: float = 0.0
    volatility_multiplier: float = 1.0
    jump_probability: float = 0.0
    jump_mean: float = 0.0
    jump_std: float = 0.0


@dataclass(frozen=True)
class MarketConfig:
    """Parameters for the market and all three strategies.

    Units are intentionally simple:
    - price is in arbitrary currency units;
    - volatility is price units / sqrt(second);
    - drift is price units / second;
    - arrival_rate is the uninformed arrival intensity per side at mid;
    - distance_decay and risk_aversion are inverse price units.
    """

    initial_mid: float = 100.0
    steps: int = 300
    dt: float = 1.0
    volatility: float = 0.20
    drift: float = 0.0
    min_mid: float = 0.01

    # At distance d, the uninformed per-side intensity is A * exp(-k*d).
    arrival_rate: float = 1.5  # A, orders / second / side at mid
    distance_decay: float = 1.25  # k, inverse price units
    informed_share: float = 0.10

    fee_per_fill: float = 0.01
    inventory_limit: int = 10
    base_half_spread: float = 0.50
    inventory_skew: float = 0.15  # price units per unit of inventory
    risk_aversion: float = 0.05

    regimes: tuple[MarketRegime, ...] = field(default_factory=tuple)

    def __post_init__(self) -> None:
        if self.initial_mid <= 0 or self.min_mid <= 0:
            raise ValueError("initial_mid and min_mid must be positive")
        if self.steps <= 0 or self.dt <= 0:
            raise ValueError("steps and dt must be positive")
        if self.volatility < 0:
            raise ValueError("volatility cannot be negative")
        if self.arrival_rate < 0:
            raise ValueError("arrival_rate cannot be negative")
        if self.distance_decay <= 0:
            raise ValueError("distance_decay must be positive")
        if not 0.0 <= self.informed_share <= 1.0:
            raise ValueError("informed_share must be between 0 and 1")
        if self.fee_per_fill < 0:
            raise ValueError("fee_per_fill cannot be negative")
        if self.inventory_limit <= 0:
            raise ValueError("inventory_limit must be a positive integer")
        if self.base_half_spread <= 0:
            raise ValueError("base_half_spread must be positive")
        if self.inventory_skew < 0:
            raise ValueError("inventory_skew cannot be negative")
        if self.risk_aversion <= 0:
            raise ValueError("risk_aversion must be positive")

        previous_end = 0
        for regime in sorted(self.regimes, key=lambda item: item.start_step):
            if regime.start_step < 0 or regime.end_step <= regime.start_step:
                raise ValueError("regime bounds must satisfy 0 <= start_step < end_step")
            if regime.start_step < previous_end:
                raise ValueError("regimes must not overlap")
            if regime.volatility_multiplier < 0:
                raise ValueError("regime volatility_multiplier cannot be negative")
            if not 0.0 <= regime.jump_probability <= 1.0:
                raise ValueError("regime jump_probability must be between 0 and 1")
            if regime.jump_std < 0:
                raise ValueError("regime jump_std cannot be negative")
            previous_end = regime.end_step


@dataclass(frozen=True)
class Quote:
    bid: float | None
    ask: float | None
    reservation_price: float
    half_spread: float


@dataclass(frozen=True)
class MarketScenario:
    """Random inputs shared by every strategy in one Monte Carlo run."""

    seed: int
    mid_prices: np.ndarray
    bid_arrival_uniforms: tuple[np.ndarray, ...]
    ask_arrival_uniforms: tuple[np.ndarray, ...]


@dataclass
class SimulationResult:
    strategy: str
    seed: int
    metrics: dict[str, float | int]
    trace: pd.DataFrame


STRATEGIES: tuple[StrategyName, ...] = (
    StrategyName.FIXED,
    StrategyName.INVENTORY_SKEWED,
    StrategyName.AVELLANEDA_STOIKOV,
)


def _active_regime(config: MarketConfig, step: int) -> MarketRegime | None:
    for regime in config.regimes:
        if regime.start_step <= step < regime.end_step:
            return regime
    return None


def build_scenario(config: MarketConfig, seed: int) -> MarketScenario:
    """Generate one market path and shared potential order arrivals.

    A base Poisson process with intensity 2*A is generated for each side.
    Strategies thin these same candidate events using their quote distance and
    informed-flow probability. This is a common-random-numbers design: all
    strategies in a run face exactly the same price path and candidate flow.
    """

    rng = np.random.default_rng(seed)
    mid_prices = np.empty(config.steps + 1, dtype=float)
    mid_prices[0] = config.initial_mid

    # Candidate order arrivals are capped at twice A per side. The thinning
    # probability in _side_fill_probability can therefore never exceed one.
    max_side_rate = 2.0 * config.arrival_rate
    candidate_counts_bid = rng.poisson(max_side_rate * config.dt, size=config.steps)
    candidate_counts_ask = rng.poisson(max_side_rate * config.dt, size=config.steps)
    bid_uniforms = tuple(rng.random(int(count)) for count in candidate_counts_bid)
    ask_uniforms = tuple(rng.random(int(count)) for count in candidate_counts_ask)

    # Build the exogenous price path from independent shocks.
    normal_shocks = rng.standard_normal(config.steps)
    jump_decisions = rng.random(config.steps)
    jump_shocks = rng.standard_normal(config.steps)

    for step in range(config.steps):
        regime = _active_regime(config, step)
        regime_drift = regime.drift if regime else 0.0
        vol_multiplier = regime.volatility_multiplier if regime else 1.0
        jump_probability = regime.jump_probability if regime else 0.0
        jump = 0.0

        if regime and jump_decisions[step] < jump_probability:
            jump = regime.jump_mean + regime.jump_std * jump_shocks[step]

        sigma = config.volatility * vol_multiplier
        change = (
            (config.drift + regime_drift) * config.dt
            + sigma * math.sqrt(config.dt) * normal_shocks[step]
            + jump
        )
        mid_prices[step + 1] = max(config.min_mid, mid_prices[step] + change)

    return MarketScenario(
        seed=int(seed),
        mid_prices=mid_prices,
        bid_arrival_uniforms=bid_uniforms,
        ask_arrival_uniforms=ask_uniforms,
    )


def calculate_quote(
    strategy: StrategyName | str,
    mid: float,
    inventory: int,
    step: int,
    config: MarketConfig,
) -> Quote:
    """Calculate bid/ask quotes for one strategy at the start of a step."""

    try:
        strategy_name = StrategyName(strategy)
    except ValueError as exc:
        raise ValueError(f"Unknown strategy: {strategy}") from exc

    if strategy_name is StrategyName.FIXED:
        reservation_price = mid
        half_spread = config.base_half_spread
    elif strategy_name is StrategyName.INVENTORY_SKEWED:
        # Positive inventory shifts both quotes down, encouraging selling.
        reservation_price = mid - inventory * config.inventory_skew
        half_spread = config.base_half_spread
    else:
        regime = _active_regime(config, step)
        vol_multiplier = regime.volatility_multiplier if regime else 1.0
        sigma = config.volatility * vol_multiplier
        remaining_time = max(config.steps - step, 1) * config.dt
        gamma = config.risk_aversion
        k = config.distance_decay

        # Avellaneda-Stoikov reservation price and symmetric half-spread.
        reservation_price = mid - inventory * gamma * (sigma**2) * remaining_time
        half_spread = (
            0.5 * gamma * (sigma**2) * remaining_time
            + math.log1p(gamma / k) / gamma
        )

    bid = reservation_price - half_spread
    ask = reservation_price + half_spread

    # Do not quote on the side that would increase inventory beyond the limit.
    if inventory >= config.inventory_limit:
        bid = None
    if inventory <= -config.inventory_limit:
        ask = None

    return Quote(
        bid=bid,
        ask=ask,
        reservation_price=float(reservation_price),
        half_spread=float(half_spread),
    )


def fill_intensity(distance: float, config: MarketConfig) -> float:
    """Uninformed per-side intensity lambda(d) = A * exp(-k*d)."""

    if distance < 0:
        raise ValueError("distance must be non-negative")
    return config.arrival_rate * math.exp(-config.distance_decay * distance)


def _side_fill_probability(
    distance: float,
    side: str,
    next_mid_change: float,
    config: MarketConfig,
) -> float:
    """Probability that a candidate event reaches our quote.

    Uninformed orders split equally between bid and ask. Informed orders know
    the next mid move: they sell into our bid before a down move and buy from
    our ask before an up move. Candidate arrivals have intensity 2*A per side.
    """

    informed_signal = (
        next_mid_change < 0 if side == "bid" else next_mid_change > 0
    )
    side_weight = (
        (1.0 - config.informed_share) / 2.0
        + config.informed_share * float(informed_signal)
    )
    return math.exp(-config.distance_decay * distance) * side_weight


def _sharpe_ratio(step_pnl: np.ndarray) -> float:
    """Horizon-scaled Sharpe (not annualized)."""

    if step_pnl.size < 2:
        return 0.0
    standard_deviation = float(np.std(step_pnl, ddof=1))
    if standard_deviation <= 1e-12:
        return 0.0
    return float(np.mean(step_pnl) / standard_deviation * math.sqrt(step_pnl.size))


def simulate_strategy(
    config: MarketConfig,
    strategy: StrategyName | str,
    scenario: MarketScenario,
) -> SimulationResult:
    """Run one strategy on a pre-generated, reproducible market scenario."""

    strategy_name = StrategyName(strategy)
    if len(scenario.mid_prices) != config.steps + 1:
        raise ValueError("scenario length does not match config.steps")
    if len(scenario.bid_arrival_uniforms) != config.steps:
        raise ValueError("scenario bid-arrival tape has the wrong length")
    if len(scenario.ask_arrival_uniforms) != config.steps:
        raise ValueError("scenario ask-arrival tape has the wrong length")

    cash = 0.0
    inventory = 0
    spread_capture = 0.0
    inventory_pnl = 0.0
    fees = 0.0
    total_fills = 0
    total_arrivals = 0
    candidate_order_events = sum(
        len(events) for events in scenario.bid_arrival_uniforms
    ) + sum(len(events) for events in scenario.ask_arrival_uniforms)
    peak_equity = 0.0
    max_drawdown = 0.0
    max_abs_inventory = 0
    inventory_sum_abs = 0.0
    records: list[dict[str, float | int | None]] = []
    step_pnl_values: list[float] = []

    for step in range(config.steps):
        mid_before = float(scenario.mid_prices[step])
        mid_after = float(scenario.mid_prices[step + 1])
        next_mid_change = mid_after - mid_before
        quote = calculate_quote(strategy_name, mid_before, inventory, step, config)

        bid_distance = abs(mid_before - quote.bid) if quote.bid is not None else 0.0
        ask_distance = abs(quote.ask - mid_before) if quote.ask is not None else 0.0
        bid_probability = (
            _side_fill_probability(bid_distance, "bid", next_mid_change, config)
            if quote.bid is not None
            else 0.0
        )
        ask_probability = (
            _side_fill_probability(ask_distance, "ask", next_mid_change, config)
            if quote.ask is not None
            else 0.0
        )

        fills_bid = 0
        fills_ask = 0
        arrivals_bid = 0
        arrivals_ask = 0

        # A sell market order hits our bid: we buy one unit.
        for uniform in scenario.bid_arrival_uniforms[step]:
            if uniform < bid_probability:
                arrivals_bid += 1
                if inventory < config.inventory_limit:
                    cash -= float(quote.bid) + config.fee_per_fill
                    inventory += 1
                    spread_capture += mid_before - float(quote.bid)
                    fees += config.fee_per_fill
                    fills_bid += 1

        # A buy market order lifts our ask: we sell one unit.
        for uniform in scenario.ask_arrival_uniforms[step]:
            if uniform < ask_probability:
                arrivals_ask += 1
                if inventory > -config.inventory_limit:
                    cash += float(quote.ask) - config.fee_per_fill
                    inventory -= 1
                    spread_capture += float(quote.ask) - mid_before
                    fees += config.fee_per_fill
                    fills_ask += 1

        step_arrivals = arrivals_bid + arrivals_ask
        step_fills = fills_bid + fills_ask
        total_arrivals += step_arrivals
        total_fills += step_fills

        # Mark the post-fill inventory to the next mid. This makes the PnL
        # identity exact: total = spread capture + inventory PnL - fees.
        step_inventory_pnl = inventory * next_mid_change
        inventory_pnl += step_inventory_pnl
        step_spread_capture = (
            fills_bid * (mid_before - float(quote.bid)) if fills_bid else 0.0
        ) + (
            fills_ask * (float(quote.ask) - mid_before) if fills_ask else 0.0
        )
        step_fees = step_fills * config.fee_per_fill
        step_pnl = step_spread_capture + step_inventory_pnl - step_fees
        step_pnl_values.append(float(step_pnl))

        equity = cash + inventory * mid_after
        peak_equity = max(peak_equity, equity)
        drawdown = peak_equity - equity
        max_drawdown = max(max_drawdown, drawdown)
        max_abs_inventory = max(max_abs_inventory, abs(inventory))
        inventory_sum_abs += abs(inventory)

        # Store the quote used during this interval alongside end-of-step state.
        records.append(
            {
                "step": step + 1,
                "time": (step + 1) * config.dt,
                "mid": mid_after,
                "quote_mid": mid_before,
                "bid": quote.bid,
                "ask": quote.ask,
                "reservation_price": quote.reservation_price,
                "half_spread": quote.half_spread,
                "inventory": inventory,
                "cash": cash,
                "equity": equity,
                "pnl": equity,
                "spread_capture_pnl": spread_capture,
                "inventory_pnl": inventory_pnl,
                "fees": fees,
                "drawdown": drawdown,
                "fills_bid": fills_bid,
                "fills_ask": fills_ask,
                "fills": total_fills,
                "arrivals": total_arrivals,
                "step_pnl": step_pnl,
            }
        )

    final_equity = cash + inventory * float(scenario.mid_prices[-1])
    # This check protects the main accounting identity during development and
    # gives callers a clear failure rather than silently exporting bad output.
    decomposed_pnl = spread_capture + inventory_pnl - fees
    if not math.isclose(final_equity, decomposed_pnl, rel_tol=1e-9, abs_tol=1e-8):
        raise ArithmeticError("PnL accounting identity failed")

    # The candidate tape is an oversampled proposal process used for thinning.
    # This fill rate includes both quote distance and inventory-cap effects.
    fill_rate = total_fills / candidate_order_events if candidate_order_events else 0.0
    quote_hit_rate = total_arrivals / candidate_order_events if candidate_order_events else 0.0
    execution_rate_given_quote_hit = total_fills / total_arrivals if total_arrivals else 0.0
    metrics: dict[str, float | int] = {
        "final_pnl": float(final_equity),
        "spread_capture_pnl": float(spread_capture),
        "inventory_pnl": float(inventory_pnl),
        "fees": float(fees),
        "fills": int(total_fills),
        "candidate_order_events": int(candidate_order_events),
        "market_order_arrivals_at_quote": int(total_arrivals),
        "fill_rate": float(fill_rate),
        "quote_hit_rate": float(quote_hit_rate),
        "execution_rate_given_quote_hit": float(execution_rate_given_quote_hit),
        "sharpe": _sharpe_ratio(np.asarray(step_pnl_values, dtype=float)),
        "max_drawdown": float(max_drawdown),
        "final_inventory": int(inventory),
        "max_abs_inventory": int(max_abs_inventory),
        "mean_abs_inventory": float(inventory_sum_abs / config.steps),
    }

    trace = pd.DataFrame.from_records(records)
    return SimulationResult(
        strategy=strategy_name.value,
        seed=int(scenario.seed),
        metrics=metrics,
        trace=trace,
    )


def run_monte_carlo(
    config: MarketConfig,
    n_runs: int = 1_000,
    base_seed: int = 20261217,
    strategies: Sequence[StrategyName | str] = STRATEGIES,
) -> pd.DataFrame:
    """Compare strategies over paired seeds (1,000 runs by default).

    Each seed creates one scenario reused by every strategy. ``n_runs`` is
    configurable for quick local smoke runs; the final experiment should use
    at least 1,000.
    """

    if n_runs <= 0:
        raise ValueError("n_runs must be positive")
    strategy_names = tuple(StrategyName(item) for item in strategies)
    if not strategy_names:
        raise ValueError("at least one strategy is required")

    seed_values = np.random.SeedSequence(base_seed).generate_state(
        n_runs, dtype=np.uint32
    )
    records: list[dict[str, float | int | str]] = []

    for run_number, seed_value in enumerate(seed_values):
        seed = int(seed_value)
        scenario = build_scenario(config, seed)
        for strategy in strategy_names:
            result = simulate_strategy(config, strategy, scenario)
            records.append(
                {
                    "run": run_number,
                    "seed": seed,
                    "strategy": result.strategy,
                    **result.metrics,
                }
            )

    return pd.DataFrame.from_records(records)


def summarize_monte_carlo(run_results: pd.DataFrame) -> pd.DataFrame:
    """Return a compact, data-derived summary for each strategy."""

    required = {"strategy", "final_pnl", "sharpe", "max_drawdown", "fill_rate"}
    missing = required.difference(run_results.columns)
    if missing:
        raise ValueError(f"run_results is missing columns: {sorted(missing)}")

    summary_rows: list[dict[str, float | int | str]] = []
    for strategy, group in run_results.groupby("strategy", sort=False):
        pnl = group["final_pnl"].astype(float)
        sharpe = group["sharpe"].astype(float)
        max_drawdown = group["max_drawdown"].astype(float)
        summary_rows.append(
            {
                "strategy": str(strategy),
                "runs": int(len(group)),
                "mean_pnl": float(pnl.mean()),
                "median_pnl": float(pnl.median()),
                "std_pnl": float(pnl.std(ddof=1)) if len(group) > 1 else 0.0,
                "pnl_p05": float(pnl.quantile(0.05)),
                "pnl_p95": float(pnl.quantile(0.95)),
                "positive_pnl_rate": float((pnl > 0).mean()),
                "losing_pnl_rate": float((pnl < 0).mean()),
                "break_even_pnl_rate": float((pnl == 0).mean()),
                "mean_spread_capture_pnl": float(group["spread_capture_pnl"].mean()),
                "mean_inventory_pnl": float(group["inventory_pnl"].mean()),
                "mean_fees": float(group["fees"].mean()),
                "mean_sharpe": float(group["sharpe"].mean()),
                "median_sharpe": float(sharpe.median()),
                "std_sharpe": float(sharpe.std(ddof=1)) if len(sharpe) > 1 else 0.0,
                "sharpe_p05": float(sharpe.quantile(0.05)),
                "sharpe_p95": float(sharpe.quantile(0.95)),
                "mean_max_drawdown": float(group["max_drawdown"].mean()),
                "median_max_drawdown": float(max_drawdown.median()),
                "std_max_drawdown": float(max_drawdown.std(ddof=1)) if len(max_drawdown) > 1 else 0.0,
                "max_drawdown_p05": float(max_drawdown.quantile(0.05)),
                "max_drawdown_p95": float(max_drawdown.quantile(0.95)),
                "mean_fill_rate": float(group["fill_rate"].mean()),
                "mean_abs_inventory": float(group["mean_abs_inventory"].mean()),
            }
        )
    return pd.DataFrame.from_records(summary_rows)


def export_results_json(
    run_results: pd.DataFrame,
    output_path: str | Path,
    config: MarketConfig | None = None,
    sample_traces: Mapping[str, pd.DataFrame] | None = None,
    metadata: Mapping[str, str | int | float] | None = None,
) -> Path:
    """Export Monte Carlo runs, aggregate summary, and optional sample paths."""

    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    summary = summarize_monte_carlo(run_results)

    payload: dict[str, object] = {
        "label": "SIMULATED RESULTS — NOT REAL-MONEY PERFORMANCE",
        "metadata": {
            "n_runs": int(run_results["run"].nunique()) if "run" in run_results else 0,
            "strategies": sorted(run_results["strategy"].unique().tolist()),
            **dict(metadata or {}),
        },
        "config": asdict(config) if config is not None else None,
        "summary": json.loads(summary.to_json(orient="records", double_precision=10)),
        "runs": json.loads(run_results.to_json(orient="records", double_precision=10)),
    }
    if sample_traces:
        payload["sample_traces"] = {
            name: json.loads(trace.to_json(orient="records", double_precision=10))
            for name, trace in sample_traces.items()
        }

    with output.open("w", encoding="utf-8") as file:
        json.dump(payload, file, indent=2, allow_nan=False)
    return output


def run_single_scenario(
    config: MarketConfig,
    seed: int = 7,
    strategies: Iterable[StrategyName | str] = STRATEGIES,
) -> dict[str, SimulationResult]:
    """Convenience helper: compare strategies on one identical scenario."""

    scenario = build_scenario(config, seed)
    return {
        StrategyName(strategy).value: simulate_strategy(config, strategy, scenario)
        for strategy in strategies
    }
