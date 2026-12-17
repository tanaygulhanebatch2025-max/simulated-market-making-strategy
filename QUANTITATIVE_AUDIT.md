# Quantitative Audit and Sensitivity Analysis

## Scope

This audit reviewed the canonical Python engine used by the 1,000-run paired Monte Carlo experiment and the JSON exports consumed by the website.

The completed baseline uses 1,000 paired runs per strategy with base seed `20261217`. The condition grid uses nine volatility/informed-share cells with 1,000 paired runs per strategy in each cell. The sensitivity export uses 1,000 paired runs per strategy for each varied parameter level.

No model parameters were changed to produce a particular result.

## Accounting and statistical findings

1. **Why the baseline is profitable in every observed run**

   The 1,000 baseline final-PnL observations contained no negative values:

   - Fixed symmetric minimum PnL: `135.53`
   - Inventory-skewed minimum PnL: `156.53`
   - Avellaneda–Stoikov minimum PnL: `180.04`

   This is an outcome of the model configuration, not a fabricated loss suppression. With no drift, fixed 300-step horizons, positive spread capture, limited inventory, and low fees, spread capture remains large relative to the realized inventory and fee components in the tested seed distribution. The result is explicitly labeled simulated and is not evidence of real profitability.

2. **Spread capture**

   Spread capture is calculated from fills using the actual quote and mid:

   - Bid fill: `mid_before - bid`
   - Ask fill: `ask - mid_before`

   It is accumulated per fill and is independent of later mark-to-market changes.

3. **Inventory PnL**

   Inventory PnL is calculated for the post-fill inventory over the actual subsequent mid-price move:

   `inventory_PnL += post_fill_inventory * (mid_after - mid_before)`

   This is the realized mark-to-market PnL of the open position over each interval. Repeated intervals produce the full open-position PnL through the horizon.

4. **Adverse selection**

   Candidate bid and ask arrivals have informed and uninformed components. A fraction `informed_share` knows the next move:

   - Bid weight increases when the next mid decreases.
   - Ask weight increases when the next mid increases.

   The uninformed component is split equally between bid and ask. A candidate still reaches a quote with probability `exp(-distance_decay * distance) * side_weight`, so informed behavior and subsequent price movement are both applied explicitly.

5. **Fees**

   Each executable bid or ask fill pays `fee_per_fill` once, and the fee is deducted from cash and from PnL. Multiple fills in an interval pay the fee repeatedly.

6. **Final open inventory**

   Final PnL is calculated as:

   `cash + final_inventory * final_mid`

   The per-step inventory PnL accounting includes the open inventory over each mid-price change. The engine separately verifies the accounting identity:

   `final_equity == spread_capture + inventory_PnL - fees`

7. **Inventory limits**

   The bid side is disabled at the positive inventory limit, and the ask side is disabled at the negative inventory limit. The simulation also checks inventory before each fill. Direct tests and the accounting scenario confirm that absolute inventory never exceeds the configured limit.

8. **Scenario pairing**

   `run_monte_carlo` derives independent run seeds with `numpy.random.SeedSequence`, builds one exogenous scenario per seed, and runs all three strategies against that identical mid-price path and arrival tape. Separate conditions use independent condition seeds, while informed-share levels within one volatility level share the same condition seed so informed-trader effects are paired.

9. **Sharpe ratio**

   The implementation uses the mean and sample standard deviation of per-step PnL:

   `mean(step_pnl) / std(step_pnl, ddof=1) * sqrt(number_of_steps)`

   This is horizon-scaled and not annualized. Constant or zero-variance step-PnL series return zero rather than dividing by zero.

10. **Maximum drawdown**

    Maximum drawdown is the largest positive difference between the running peak of cash plus marked inventory and current marked equity. It begins with peak equity at zero. This is a PnL/equity drawdown in the model’s arbitrary currency units, not an annualized return drawdown.

11. **Condition isolation**

    The nine condition cells vary volatility at `0.10`, `0.20`, and `0.35` and informed share at `0.00`, `0.10`, and `0.25`. At each fixed volatility, all informed-share levels use the same exogenous seed sequence. Other baseline parameters remain fixed. Volatility changes the generated price process, while informed-share changes only the fill-side weight for the existing scenario.

## Sensitivity findings

The sensitivity export uses 1,000 paired runs per strategy per parameter level:

- **Adverse selection:** 1,000-run mean PnL for Avellaneda–Stoikov was `228.802319` at informed share 0, `223.699292` at 0.10, `213.953214` at 0.25, and `202.098218` at 0.40. It remained mean-PnL leader at every level. Inventory-skewed was `202.189891`, `193.347044`, `177.811907`, and `158.632172`, respectively. Every adverse-selection level had a 100% profitable-run rate for all strategies.
- **Fees:** mean PnL for Avellaneda–Stoikov was `227.322389` at fee `0.000`, `224.192199` at `0.010`, `211.671439` at `0.050`, and `196.020489` at `0.100`. Fixed symmetric was `223.452864`, `218.851954`, `200.448314`, and `177.443764`. Inventory-skewed was `198.460480`, `193.453770`, `173.426930`, and `148.393380`. Every fee level had a 100% profitable-run rate for all strategies.
- **Volatility:** at volatility `0.10`, Avellaneda–Stoikov mean PnL was `252.527090`, versus `221.670708` fixed symmetric and `197.199009` inventory-skewed. At `0.20`, the values were `223.931316`, `218.145256`, and `193.384968`. At `0.35`, fixed symmetric led at `212.857079`, followed by inventory-skewed `187.663907` and Avellaneda–Stoikov `117.143222`. Every volatility level had a 100% profitable-run rate for all strategies.
- **Arrival intensity:** at `A=0.50`, mean PnL was `72.501394` fixed symmetric, `65.564805` inventory-skewed, and `76.707525` Avellaneda–Stoikov. Fixed symmetric had 99.9% profitable runs (`0.1%` losing). At `A=1.50`, the means were `218.255651`, `193.519227`, and `223.681920`. At `A=3.00`, fixed symmetric led at `433.150848`, followed by Avellaneda–Stoikov `407.154649` and inventory-skewed `368.854735`. The 1.50 and 3.00 levels had 100% profitable runs for all strategies.

## Model limitations

- No queue position or exchange matching priority is modeled.
- Candidate orders are oversampled and thinned rather than representing a full limit-order book.
- Fills are one unit and arrive without partial fills or latency.
- The price process is arithmetic and exogenous.
- Inventory is capped, but there is no liquidation, financing, margin, or market-impact cost.
- Fees are constant per fill and are not venue-calibrated.
- Sharpe uses per-step PnL rather than external time or real returns.
- The positive-run result is a seed- and assumption-dependent sample, not a forecast or real-money performance claim.

## Exported artifacts

- `frontend/src/data/dashboard-results.json`: website baseline and condition/sensitivity summaries.
- `frontend/src/data/experiment-results.json`: complete baseline and condition per-run results.
- `frontend/src/data/sensitivity-results.json`: complete parameter-level sensitivity per-run results and summaries.
