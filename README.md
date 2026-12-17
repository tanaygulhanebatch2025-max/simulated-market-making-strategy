# Simulated Market-Making Strategy

> **SIMULATED ONLY — NOT REAL-MONEY PERFORMANCE OR INVESTMENT ADVICE.**

An educational market-making project with a reproducible Python simulation engine and a static React dashboard. It is designed so the quote formulas, order flow, cash/inventory accounting, and performance metrics can be explained in an internship interview.

## Live Project

- **GitHub Repository:** [https://github.com/tanaygulhanebatch2025-max/simulated-market-making-strategy](https://github.com/tanaygulhanebatch2025-max/simulated-market-making-strategy)
- **Live Simulation Dashboard:** [https://simulated-market-making-strategy.vercel.app/](https://simulated-market-making-strategy.vercel.app/)
- **Interactive Playground:** [https://simulated-market-making-strategy.vercel.app/#playground](https://simulated-market-making-strategy.vercel.app/#playground)
- **GitHub Pages Mirror:** [https://tanaygulhanebatch2025-max.github.io/simulated-market-making-strategy/](https://tanaygulhanebatch2025-max.github.io/simulated-market-making-strategy/)

The live dashboard will provide direct browser-side access to all three strategies and the interactive playground; no Python server or local environment is required.

## Technologies

- Python 3.10+, NumPy and pandas
- React 18, TypeScript and Vite
- Recharts
- Vitest
- GitHub Actions
- Vercel static hosting

## Repository layout

```text
simulated-market-making/
├── market_making/                 # Canonical Python simulation engine
├── tests/                         # Python unit tests
├── scripts/
│   ├── generate_dashboard_data.py # Python-generated static dashboard results
│   ├── generate_parity_fixture.py # Shared Python/browser deterministic fixture
│   └── check_browser_parity.mjs   # Cross-language parity check
├── frontend/                      # React + Vite + Recharts website
│   ├── public/resume.pdf           # Resume linked from the website
│   └── src/
│       ├── simulation/engine.ts    # Browser simulation kernel
│       └── data/                   # Python-generated results and parity fixture
└── README.md
```

## Python engine setup

Requires Python 3.10+.

```bash
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
```

Run a single common scenario through the three strategies:

```bash
python - <<'PY'
from market_making import MarketConfig, run_single_scenario

config = MarketConfig(steps=300, volatility=0.20)
results = run_single_scenario(config, seed=7)
for strategy, result in results.items():
    print(strategy, result.metrics)
PY
```

Run Python unit tests:

```bash
python -m pytest -q
```

For a clean reproducibility run, use a fresh virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install pytest
python scripts/generate_dashboard_data.py
python scripts/generate_parity_fixture.py
python -m pytest -q
```

## Website setup

Requires Node.js 20.19+ or 22.12+.

```bash
cd frontend
npm ci
npm run dev
```

Run the browser tests and build the static site:

```bash
npm test
npm run build
npm run preview
```

The frontend includes:

- Plain-English market-making overview.
- Model assumptions and equations.
- Simulated mid-price, bid/ask, and inventory charts.
- A PnL distribution and strategy comparison table.
- A browser playground with volatility, risk-aversion, order-arrival-rate, and informed-share sliders.
- Limitations and a simulated-results disclaimer.

## Browser/Python correctness

The Python implementation in `market_making/engine.py` is the canonical model. The TypeScript implementation mirrors its quote formulas, fill probabilities, fill ordering, cash/inventory updates, fee treatment, PnL decomposition, Sharpe calculation, and drawdown calculation.

The parity fixture is generated from Python:

```bash
python scripts/generate_parity_fixture.py
```

Then check the TypeScript engine against that exact fixture:

```bash
cd frontend
npm test
```

The parity test feeds both implementations the **same pre-generated price path and candidate-order uniform values**, then checks every metric and every trace field for all strategies to a `1e-9` tolerance. Python NumPy and the browser use different random-number generators, so the parity test intentionally verifies the simulation logic on common inputs rather than claiming their independently generated random paths will match seed-for-seed.

A direct check is also available with Node.js 22:

```bash
node --experimental-strip-types scripts/check_browser_parity.mjs
```

## Website data provenance and experiment findings

Generate the reproducible result dataset from the Python engine (not from hand-entered values):

```bash
python scripts/generate_dashboard_data.py
```

The completed experiment uses **1,000 paired runs per strategy** for the baseline and **1,000 paired runs per strategy** in each of nine volatility/informed-share condition cells. Each seed creates one identical exogenous scenario reused by all three strategies. Independent seeds are derived with `numpy.random.SeedSequence`.

Complete per-run baseline and condition results plus all aggregates are exported to `frontend/src/data/experiment-results.json`. The website consumes `dashboard-results.json`, which contains the baseline per-run records and all condition aggregate summaries.

The baseline actual results are:

- Avellaneda–Stoikov: mean PnL **223.01** simulated units, median **222.55**, standard deviation **14.27**, and profitable-run rate **100%**.
- Fixed symmetric: mean PnL **217.67** simulated units, median **218.38**, standard deviation **23.30**, and profitable-run rate **100%**.
- Inventory-skewed: mean PnL **192.70** simulated units, median **192.69**, standard deviation **11.15**, and profitable-run rate **100%**.

Inventory-skewed quoting reduced mean absolute inventory and mean drawdown but also reduced spread capture in the baseline. Avellaneda–Stoikov led mean PnL and lowest mean drawdown. Across the condition grid, Avellaneda–Stoikov led at volatility 0.10 and 0.20, while fixed symmetric led at volatility 0.35. Higher informed-trader share generally reduced mean PnL and was most adverse for the Avellaneda–Stoikov rule.

These observations change with model assumptions, sample size, and seeds. They are simulated-model results, not real-money performance.

The independent accounting and statistical review is documented in [QUANTITATIVE_AUDIT.md](QUANTITATIVE_AUDIT.md). It includes spread, inventory, fee, adverse-selection, drawdown, Sharpe, and condition-isolation checks plus the four-factor sensitivity export.

## GitHub setup

1. Create the public repository named `simulated-market-making-strategy`.
2. Add this workspace as `origin`:

   ```bash
   git add .
   git commit -m "Build reproducible market-making simulation and quantitative research dashboard"
   git branch -M main
   git remote add origin https://github.com/tanaygulhanebatch2025-max/simulated-market-making-strategy.git
   git push -u origin main
   ```

3. The repository link is configured in `frontend/src/data/siteLinks.ts`.
4. `frontend/public/resume.pdf` is the public resume download.

### GitHub Pages

GitHub Pages configuration is included in `.github/workflows/deploy-pages.yml`. In the repository settings, choose **Pages → Source: GitHub Actions**. Pushing to `main` will build `frontend/dist` and deploy it.

### Vercel

Import the GitHub repository in Vercel and configure:

- Root Directory: `frontend`
- Framework Preset: Vite
- Install Command: `npm ci`
- Build Command: `npm run build`
- Output Directory: `dist`

`frontend/vercel.json` records this configuration. No environment variables or backend services are required.

The frontend is static and does not require a backend service.

## Model summary

- **Price:** arithmetic random walk with configurable volatility and drift; regimes may temporarily change drift/volatility and add jumps.
- **Order flow:** Poisson candidate arrivals. Uninformed per-side intensity follows `lambda(d) = A * exp(-k*d)`.
- **Informed flow:** a configured share observes the next mid-price direction and preferentially trades against the quote exposed to adverse selection.
- **Strategies:** fixed symmetric spread, inventory-skewed reservation level, and a simplified Avellaneda–Stoikov reservation price and optimal spread.
- **Controls:** per-fill fees and a hard inventory limit.
- **Accounting:** `total PnL = spread capture + inventory PnL - fees`.
- **Metrics:** candidate-event fill rate, quote-hit rate, execution rate conditional on a quote hit, horizon-scaled Sharpe, maximum drawdown, and inventory statistics.
- **Fair comparison:** the Monte Carlo runner reuses the same generated scenario across strategies within each run (common random numbers).

## Strategy explanations

- **Fixed symmetric:** quotes one symmetric spread around the mid-price and does not change quote levels for inventory or horizon.
- **Inventory-skewed:** moves the reservation level down when inventory is positive and up when inventory is negative, encouraging inventory reduction.
- **Avellaneda–Stoikov:** adjusts reservation price and half-spread using inventory, volatility, risk aversion, remaining horizon and order-distance sensitivity.

The core PnL identity is:

```text
final PnL = spread capture + inventory PnL - transaction fees
```

## Architecture

```text
market_making/engine.py
  Canonical Python simulation and Monte Carlo runner

scripts/generate_dashboard_data.py
  Reproducible baseline, condition and sensitivity exports

frontend/src/simulation/engine.ts
  Browser parity implementation used by the playground

frontend/src/data/
  Generated JSON datasets and parity fixture

frontend/src/App.tsx
  Dashboard, results, playground and navigation
```

## Screenshots

### Quantitative Results

![Simulated results dashboard](docs/screenshots/results.png)

### Interactive Playground

![Interactive browser simulation playground](docs/screenshots/playground.png)

## Limitations

The model does not represent queue position, exchange matching rules, latency, market impact, multiple price levels, partial fills, calibrated stochastic volatility, or real venue data. It is not a trading system.

## Project status

- [x] Stage 1 — Python simulation engine
- [x] Stage 2 — Unit tests
- [x] Stage 3 — Full 1,000-run experiment study and condition analysis
- [x] Stage 4 — Static React dashboard and browser simulation parity check

Stage 4 now consumes the completed Python experiment data. The dashboard uses 1,000 baseline paired runs plus condition aggregate summaries, while the complete per-run export is stored separately.
