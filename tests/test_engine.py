"""Unit tests for the educational market-making simulator.

Run with: python -m pytest
"""

import math

import numpy as np
import pandas as pd
import pytest

from market_making.engine import _sharpe_ratio, _side_fill_probability

from market_making import (
    MarketConfig,
    MarketScenario,
    StrategyName,
    build_scenario,
    calculate_quote,
    fill_intensity,
    run_monte_carlo,
    run_single_scenario,
    simulate_strategy,
    summarize_monte_carlo,
)


def make_scenario(
    *,
    prices=(100.0, 100.0),
    bid_events=((),),
    ask_events=((),),
    seed=123,
):
    """Build a deterministic scenario for testing individual fills."""
    return MarketScenario(
        seed=seed,
        mid_prices=np.asarray(prices, dtype=float),
        bid_arrival_uniforms=tuple(np.asarray(x, dtype=float) for x in bid_events),
        ask_arrival_uniforms=tuple(np.asarray(x, dtype=float) for x in ask_events),
    )


def basic_config(**overrides):
    """Small, deterministic config with simple quote prices."""
    values = {
        "steps": 1,
        "volatility": 0.0,
        "arrival_rate": 1.0,
        "distance_decay": 1.0,
        "informed_share": 0.0,
        "fee_per_fill": 0.10,
        "inventory_limit": 2,
        "base_half_spread": 0.50,
    }
    values.update(overrides)
    return MarketConfig(**values)


# ---------------------------------------------------------------------------
# Quote calculations
# ---------------------------------------------------------------------------


def test_fixed_strategy_quotes_symmetric_spread_around_mid():
    config = basic_config()

    quote = calculate_quote(StrategyName.FIXED, 100.0, 0, 0, config)

    assert quote.reservation_price == pytest.approx(100.0)
    assert quote.half_spread == pytest.approx(0.50)
    assert quote.bid == pytest.approx(99.50)
    assert quote.ask == pytest.approx(100.50)


def test_inventory_skew_moves_quotes_down_when_long():
    config = basic_config(inventory_skew=0.20, inventory_limit=5)

    quote = calculate_quote(StrategyName.INVENTORY_SKEWED, 100.0, 3, 0, config)

    assert quote.reservation_price == pytest.approx(99.40)
    assert quote.bid == pytest.approx(98.90)
    assert quote.ask == pytest.approx(99.90)


def test_inventory_skew_moves_quotes_up_when_short():
    config = basic_config(inventory_skew=0.20, inventory_limit=5)

    quote = calculate_quote(StrategyName.INVENTORY_SKEWED, 100.0, -3, 0, config)

    assert quote.reservation_price == pytest.approx(100.60)
    assert quote.bid == pytest.approx(100.10)
    assert quote.ask == pytest.approx(101.10)


def test_avellaneda_stoikov_quote_matches_documented_formula():
    config = basic_config(
        steps=10,
        volatility=0.20,
        risk_aversion=0.10,
        distance_decay=1.25,
        inventory_limit=5,
    )
    step = 4
    inventory = 2
    mid = 100.0
    sigma = config.volatility
    tau = (config.steps - step) * config.dt
    gamma = config.risk_aversion
    k = config.distance_decay

    expected_reservation = mid - inventory * gamma * sigma**2 * tau
    expected_half_spread = (
        0.5 * gamma * sigma**2 * tau + math.log1p(gamma / k) / gamma
    )

    quote = calculate_quote(StrategyName.AVELLANEDA_STOIKOV, mid, inventory, step, config)

    assert quote.reservation_price == pytest.approx(expected_reservation)
    assert quote.half_spread == pytest.approx(expected_half_spread)
    assert quote.bid == pytest.approx(expected_reservation - expected_half_spread)
    assert quote.ask == pytest.approx(expected_reservation + expected_half_spread)


def test_inventory_limit_disables_only_inventory_increasing_side():
    config = basic_config(inventory_limit=2)

    long_quote = calculate_quote(StrategyName.FIXED, 100.0, 2, 0, config)
    short_quote = calculate_quote(StrategyName.FIXED, 100.0, -2, 0, config)

    assert long_quote.bid is None
    assert long_quote.ask is not None
    assert short_quote.bid is not None
    assert short_quote.ask is None


def test_fill_intensity_decays_exponentially_with_distance():
    config = basic_config(arrival_rate=2.0, distance_decay=0.75)

    at_mid = fill_intensity(0.0, config)
    one_unit_away = fill_intensity(1.0, config)
    two_units_away = fill_intensity(2.0, config)

    assert at_mid == pytest.approx(2.0)
    assert one_unit_away == pytest.approx(2.0 * math.exp(-0.75))
    assert two_units_away == pytest.approx(2.0 * math.exp(-1.50))
    assert at_mid > one_unit_away > two_units_away
    with pytest.raises(ValueError):
        fill_intensity(-0.01, config)


# ---------------------------------------------------------------------------
# Cash, inventory, and PnL accounting
# ---------------------------------------------------------------------------


def test_one_bid_fill_updates_cash_inventory_fees_and_pnl_correctly():
    config = basic_config()
    scenario = make_scenario(
        prices=(100.0, 100.0),
        bid_events=((0.0,),),  # guaranteed to pass the fill threshold
        ask_events=((),),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    # Buy one unit at 99.50 and pay a 0.10 fee.
    assert result.trace.iloc[-1]["cash"] == pytest.approx(-99.60)
    assert result.trace.iloc[-1]["inventory"] == 1
    assert result.metrics["spread_capture_pnl"] == pytest.approx(0.50)
    assert result.metrics["inventory_pnl"] == pytest.approx(0.0)
    assert result.metrics["fees"] == pytest.approx(0.10)
    assert result.metrics["final_pnl"] == pytest.approx(0.40)


def test_bid_and_ask_fills_flatten_inventory_and_account_for_both_fees():
    config = basic_config()
    scenario = make_scenario(
        prices=(100.0, 100.0),
        bid_events=((0.0,),),
        ask_events=((0.0,),),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    assert result.metrics["final_inventory"] == 0
    assert result.trace.iloc[-1]["cash"] == pytest.approx(0.80)
    assert result.metrics["spread_capture_pnl"] == pytest.approx(1.00)
    assert result.metrics["fees"] == pytest.approx(0.20)
    assert result.metrics["final_pnl"] == pytest.approx(0.80)


def test_inventory_pnl_uses_inventory_held_over_the_next_price_move():
    config = basic_config(fee_per_fill=0.0)
    scenario = make_scenario(
        prices=(100.0, 102.0),
        bid_events=((0.0,),),
        ask_events=((),),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    assert result.metrics["final_inventory"] == 1
    assert result.metrics["inventory_pnl"] == pytest.approx(2.0)
    assert result.metrics["spread_capture_pnl"] == pytest.approx(0.50)
    assert result.metrics["final_pnl"] == pytest.approx(2.50)


def test_inventory_never_exceeds_hard_limit_even_with_many_candidate_events():
    config = basic_config(inventory_limit=2)
    scenario = make_scenario(
        prices=(100.0, 100.0),
        bid_events=((0.0,) * 10,),
        ask_events=((),),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    assert result.metrics["final_inventory"] == 2
    assert result.metrics["max_abs_inventory"] == 2
    assert result.metrics["fills"] == 2
    # Eight additional candidate matches were blocked by the inventory cap.
    assert result.metrics["candidate_order_events"] == 10
    assert result.metrics["market_order_arrivals_at_quote"] == 10
    assert result.metrics["fill_rate"] == pytest.approx(0.20)
    assert result.metrics["quote_hit_rate"] == pytest.approx(1.0)
    assert result.metrics["execution_rate_given_quote_hit"] == pytest.approx(0.20)


def test_fill_rate_includes_candidate_orders_that_do_not_reach_the_quote():
    config = basic_config()
    scenario = make_scenario(
        prices=(100.0, 100.0),
        bid_events=((0.10, 0.20, 0.40),),
        ask_events=((),),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    # With a 0.50 quote distance and no informed flow, the bid hit threshold
    # is exp(-0.50) / 2 ~= 0.303. Two of three candidates reach the bid.
    assert result.metrics["candidate_order_events"] == 3
    assert result.metrics["market_order_arrivals_at_quote"] == 2
    assert result.metrics["fills"] == 2
    assert result.metrics["fill_rate"] == pytest.approx(2 / 3)
    assert result.metrics["quote_hit_rate"] == pytest.approx(2 / 3)
    assert result.metrics["execution_rate_given_quote_hit"] == pytest.approx(1.0)


def test_accounting_identity_holds_for_all_strategies_on_one_scenario():
    config = MarketConfig(steps=80, volatility=0.35, informed_share=0.25)
    results = run_single_scenario(config, seed=99)

    for result in results.values():
        decomposed = (
            result.metrics["spread_capture_pnl"]
            + result.metrics["inventory_pnl"]
            - result.metrics["fees"]
        )
        assert result.metrics["final_pnl"] == pytest.approx(decomposed, abs=1e-8)
        assert result.trace["inventory"].abs().max() <= config.inventory_limit


def test_adverse_selection_uses_subsequent_price_movement_per_side():
    config = basic_config(informed_share=0.40)

    bid_down = _side_fill_probability(0.0, "bid", -1.0, config)
    bid_up = _side_fill_probability(0.0, "bid", 1.0, config)
    ask_up = _side_fill_probability(0.0, "ask", 1.0, config)
    ask_down = _side_fill_probability(0.0, "ask", -1.0, config)

    assert bid_down > bid_up
    assert ask_up > ask_down
    assert bid_down == pytest.approx(0.70)
    assert bid_up == pytest.approx(0.30)
    assert ask_up == pytest.approx(0.70)
    assert ask_down == pytest.approx(0.30)


def test_open_inventory_is_marked_to_final_mid_in_pnl():
    config = basic_config(steps=2, fee_per_fill=0.0, inventory_limit=2)
    scenario = make_scenario(
        prices=(100.0, 102.0, 104.0),
        bid_events=((0.0,), ()),
        ask_events=((), ()),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    assert result.metrics["final_inventory"] == 1
    assert result.metrics["inventory_pnl"] == pytest.approx(4.0)
    assert result.metrics["final_pnl"] == pytest.approx(4.5)


def test_maximum_drawdown_uses_marked_equity_after_each_step():
    config = basic_config(steps=2, fee_per_fill=0.0, base_half_spread=0.50)
    scenario = make_scenario(
        prices=(100.0, 110.0, 90.0),
        bid_events=((0.0,), ()),
        ask_events=((), ()),
    )

    result = simulate_strategy(config, StrategyName.FIXED, scenario)

    assert result.metrics["final_inventory"] == 1
    assert result.metrics["max_drawdown"] == pytest.approx(20.0)


def test_horizon_scaled_sharpe_is_well_defined_for_constant_or_zero_pnl():
    assert _sharpe_ratio(np.asarray([1.0, 1.0, 1.0])) == 0.0
    assert _sharpe_ratio(np.asarray([1.0, -1.0])) == 0.0


# ---------------------------------------------------------------------------
# Reproducibility and Monte Carlo pairing
# ---------------------------------------------------------------------------


def test_scenario_generation_is_reproducible_for_same_seed():
    config = MarketConfig(steps=50, volatility=0.30)

    first = build_scenario(config, seed=321)
    second = build_scenario(config, seed=321)

    np.testing.assert_array_equal(first.mid_prices, second.mid_prices)
    for first_step, second_step in zip(first.bid_arrival_uniforms, second.bid_arrival_uniforms):
        np.testing.assert_array_equal(first_step, second_step)
    for first_step, second_step in zip(first.ask_arrival_uniforms, second.ask_arrival_uniforms):
        np.testing.assert_array_equal(first_step, second_step)


def test_monte_carlo_pairs_the_same_seed_across_strategies():
    config = MarketConfig(steps=20, volatility=0.15)

    results = run_monte_carlo(config, n_runs=4, base_seed=42)

    assert len(results) == 4 * 3
    seeds_per_run = results.groupby("run")["seed"].nunique()
    strategies_per_run = results.groupby("run")["strategy"].nunique()
    assert (seeds_per_run == 1).all()
    assert (strategies_per_run == 3).all()


def test_monte_carlo_results_are_reproducible():
    config = MarketConfig(steps=25, volatility=0.10)

    first = run_monte_carlo(config, n_runs=3, base_seed=777)
    second = run_monte_carlo(config, n_runs=3, base_seed=777)

    pd.testing.assert_frame_equal(first, second)


def test_monte_carlo_summary_includes_distribution_statistics():
    config = MarketConfig(steps=25, volatility=0.10)
    results = run_monte_carlo(config, n_runs=8, base_seed=314)
    summary = summarize_monte_carlo(results)

    required = {
        "std_pnl",
        "positive_pnl_rate",
        "losing_pnl_rate",
        "median_sharpe",
        "std_sharpe",
        "median_max_drawdown",
        "std_max_drawdown",
    }
    assert required.issubset(summary.columns)
    assert (summary["runs"] == 8).all()
    rate_sums = (
        summary["positive_pnl_rate"]
        + summary["losing_pnl_rate"]
        + summary["break_even_pnl_rate"]
    )
    assert np.asarray(rate_sums).tolist() == pytest.approx([1.0] * len(rate_sums))


def test_invalid_scenario_length_is_rejected():
    config = basic_config(steps=2)
    scenario = make_scenario(prices=(100.0, 100.0))

    with pytest.raises(ValueError, match="scenario length"):
        simulate_strategy(config, StrategyName.FIXED, scenario)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"steps": 0},
        {"dt": 0},
        {"volatility": -0.1},
        {"arrival_rate": -1.0},
        {"distance_decay": 0.0},
        {"informed_share": 1.1},
        {"fee_per_fill": -0.01},
        {"inventory_limit": 0},
        {"base_half_spread": 0.0},
        {"risk_aversion": 0.0},
    ],
)
def test_invalid_market_configuration_is_rejected(kwargs):
    with pytest.raises(ValueError):
        MarketConfig(**kwargs)
