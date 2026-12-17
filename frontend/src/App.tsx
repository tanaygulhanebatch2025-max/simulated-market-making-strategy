import { useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import dashboardJson from "./data/dashboard-results.json";
import type { ConditionSummary, DashboardData, DashboardRun, SensitivitySummary, StrategySummary } from "./data/types";
import { GITHUB_URL, LIVE_DEMO_URL, RESUME_URL } from "./data/siteLinks";
import {
  DEFAULT_CONFIG,
  STRATEGIES,
  STRATEGY_LABELS,
  generateScenario,
  simulateAllStrategies,
  calculateQuote,
  type MarketConfig,
  type SimulationResult,
  type StrategyName,
} from "./simulation/engine";
import "./styles.css";

const dashboard = dashboardJson as DashboardData;
const strategyColors: Record<StrategyName, string> = {
  fixed_symmetric: "#64a7ff",
  inventory_skewed: "#35d6b1",
  avellaneda_stoikov: "#c49aff",
};
const strategyShort: Record<StrategyName, string> = {
  fixed_symmetric: "Fixed",
  inventory_skewed: "Inventory skew",
  avellaneda_stoikov: "A–S",
};
const currency = (value: number) =>
  `${value < 0 ? "−" : ""}$${Math.abs(value).toFixed(2)}`;
const number = (value: number, digits = 2) => value.toFixed(digits);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function SectionHeading({
  eyebrow,
  title,
  description,
  id,
}: {
  eyebrow: string;
  title: string;
  description: string;
  id?: string;
}) {
  return (
    <div className="section-heading" id={id}>
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="stat-card">
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

function buildHistogram(runs: DashboardRun[], binCount = 14) {
  const values = runs.map((run) => run.final_pnl);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = max > min ? (max - min) / binCount : 1;
  const bins = Array.from({ length: binCount }, (_, index) => {
    const lower = min + index * width;
    const upper = index === binCount - 1 ? max : lower + width;
    return {
      bin: `${lower.toFixed(0)}–${upper.toFixed(0)}`,
      fixed_symmetric: 0,
      inventory_skewed: 0,
      avellaneda_stoikov: 0,
    };
  });
  for (const run of runs) {
    const index = Math.min(binCount - 1, Math.floor((run.final_pnl - min) / width));
    bins[index][run.strategy] += 1;
  }
  return bins;
}

function OverviewSection({
  controls,
  snapshotStrategy,
  onSnapshotStrategyChange,
}: {
  controls: PlaygroundControls;
  snapshotStrategy: StrategyName;
  onSnapshotStrategyChange: (strategy: StrategyName) => void;
}) {
  const strategyCount = dashboard.metadata.strategies.length;
  const snapshotConfig: MarketConfig = { ...DEFAULT_CONFIG, ...controls, steps: dashboard.config.steps };
  const snapshotQuote = calculateQuote(
    snapshotStrategy,
    dashboard.config.initial_mid,
    0,
    0,
    snapshotConfig,
  );
  return (
    <section className="section overview-section" id="overview" aria-labelledby="overview-title">
      <div className="hero-copy">
        <div className="eyebrow"><span className="pulse-dot" /> Quant research project · educational simulator</div>
        <h1 id="overview-title">Make a market.<br /><span>Manage the risk.</span></h1>
        <p className="hero-description">
          A transparent simulation of how market makers quote bid and ask prices, earn the spread,
          and manage the inventory risk that comes with every fill.
        </p>
        <div className="hero-actions">
          <a className="button button-primary" href="#results">Explore simulated results <span>↘</span></a>
          <a className="button button-quiet" href="#playground">Open live playground <span>↗</span></a>
          <a className="button button-quiet" href="#model">Understand the model</a>
        </div>
      </div>
      <div className="hero-visual" aria-label="Illustration of a simulated bid ask order book">
        <div className="visual-topline">
          <span>ORDER BOOK SNAPSHOT · SIMULATED</span>
          <label className="snapshot-scenario">
            <span>SCENARIO</span>
            <select
              value={snapshotStrategy}
              onChange={(event) => onSnapshotStrategyChange(event.target.value as StrategyName)}
              aria-label="Order book scenario"
            >
              {STRATEGIES.map((strategy) => (
                <option key={strategy} value={strategy}>{STRATEGY_LABELS[strategy]}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="book-mid">
          <span>REFERENCE MID</span>
          <strong>{currency(dashboard.config.initial_mid)}</strong>
          <small>Model config · inventory {number(0, 0)} units</small>
        </div>
        <div className="book-sides">
          <div className="book-side bid-side">
            <span>BID · BUY</span>
            <strong>{snapshotQuote.bid === null ? "LIMITED" : currency(snapshotQuote.bid)}</strong>
            <small>Selected {STRATEGY_LABELS[snapshotStrategy]} quote</small>
          </div>
          <div className="book-side ask-side">
            <span>ASK · SELL</span>
            <strong>{snapshotQuote.ask === null ? "LIMITED" : currency(snapshotQuote.ask)}</strong>
            <small>Selected {STRATEGY_LABELS[snapshotStrategy]} quote</small>
          </div>
        </div>
        <div className="visual-footer"><span>SPREAD CAPTURE</span><span>INVENTORY EXPOSURE</span><span>ADVERSE SELECTION</span></div>
      </div>
      <div className="hero-stats">
        <StatCard label="STRATEGIES" value={String(strategyCount)} detail="Compared on shared scenarios" />
        <StatCard label="PAIRED RUNS" value={dashboard.metadata.n_runs.toLocaleString()} detail="Reproducible runs generated by Python" />
        <StatCard label="STEPS / RUN" value={dashboard.config.steps.toLocaleString()} detail="Discrete simulation intervals" />
        <StatCard label="RESULT STATUS" value="Simulated" detail="No real orders or capital" />
      </div>
      <div className="plain-language-card">
        <div className="plain-icon">↗</div>
        <div>
          <h3>What is market making?</h3>
          <p>
            A market maker continuously offers to buy at a bid and sell at a higher ask. The gap is
            the spread. The challenge is that fills change inventory, and the next price move can
            make the position more or less valuable. A good quoting rule balances earning spread
            against inventory and adverse-selection risk.
          </p>
        </div>
      </div>
    </section>
  );
}

function ModelSection() {
  return (
    <section className="section" aria-labelledby="model-title">
      <SectionHeading
        eyebrow="01 / Model"
        title="Simple assumptions. Explicit equations."
        description="The simulator uses a deliberately small model so each assumption can be traced back to a line of code."
        id="model"
      />
      <div className="model-grid">
        <article className="model-card model-card-wide">
          <div className="model-card-head"><span className="model-index">A</span><span>PRICE PROCESS</span></div>
          <div className="formula">S<sub>t+1</sub> = max(S<sub>min</sub>, S<sub>t</sub> + μΔt + σ√Δt Z<sub>t</sub> + J<sub>t</sub>)</div>
          <p>The mid-price follows an arithmetic random walk. <b>σ</b> controls volatility, <b>μ</b> is drift, and an optional regime can add jumps or temporarily change volatility.</p>
        </article>
        <article className="model-card">
          <div className="model-card-head"><span className="model-index">B</span><span>ORDER ARRIVALS</span></div>
          <div className="formula">λ(d) = A e<sup>−kd</sup></div>
          <p>Orders arrive randomly. A quote farther from mid has a lower chance of being reached. <b>A</b> sets baseline activity and <b>k</b> controls distance sensitivity.</p>
        </article>
        <article className="model-card">
          <div className="model-card-head"><span className="model-index">C</span><span>INVENTORY SKEW</span></div>
          <div className="formula">r = S − q · η</div>
          <p>When inventory <b>q</b> is positive, the reservation level <b>r</b> moves down. This makes buying less attractive and selling more attractive.</p>
        </article>
        <article className="model-card model-card-wide">
          <div className="model-card-head"><span className="model-index">D</span><span>AVELLANEDA–STOIKOV</span></div>
          <div className="formula formula-stack">
            <span>r = S − qγσ²τ</span>
            <span>h = ½γσ²τ + ln(1 + γ/k) / γ</span>
            <span>bid = r − h &nbsp; ask = r + h</span>
          </div>
          <p>The reservation price adjusts for inventory over the remaining horizon <b>τ</b>. The half-spread <b>h</b> widens with risk and volatility. This is a simplified constant-parameter version intended for learning.</p>
        </article>
        <article className="model-card">
          <div className="model-card-head"><span className="model-index">E</span><span>ADVERSE SELECTION</span></div>
          <div className="formula">P(fill) ∝ e<sup>−kd</sup> · w</div>
          <p>A fraction of traders observes the next price direction. They are more likely to sell into the bid before a down move, or buy from the ask before an up move.</p>
        </article>
        <article className="model-card">
          <div className="model-card-head"><span className="model-index">F</span><span>PNL ACCOUNTING</span></div>
          <div className="formula formula-small">PnL = spread + inventory − fees</div>
          <p>Cash and inventory are updated on every fill. The remaining position is marked to the next mid-price, with fees deducted immediately.</p>
        </article>
      </div>
      <div className="config-strip">
        <span>BASELINE CONFIGURATION FROM PYTHON</span>
        <div><small>Volatility</small><b>{dashboard.config.volatility.toFixed(2)}</b></div>
        <div><small>Arrival rate A</small><b>{dashboard.config.arrival_rate.toFixed(2)}</b></div>
        <div><small>Distance decay k</small><b>{dashboard.config.distance_decay.toFixed(2)}</b></div>
        <div><small>Informed share</small><b>{percent(dashboard.config.informed_share)}</b></div>
        <div><small>Inventory limit</small><b>{dashboard.config.inventory_limit}</b></div>
        <div><small>Fee / fill</small><b>{dashboard.config.fee_per_fill.toFixed(3)}</b></div>
      </div>
    </section>
  );
}

function ChartPanel({ title, subtitle, children, className = "" }: { title: string; subtitle: string; children: ReactNode; className?: string }) {
  return (
    <article className={`chart-panel ${className}`}>
      <div className="panel-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><span className="panel-tag">SIMULATED</span></div>
      {children}
    </article>
  );
}

function ResultsSection() {
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyName>("avellaneda_stoikov");
  const trace = dashboard.sample_traces[selectedStrategy];
  const histogram = useMemo(() => buildHistogram(dashboard.runs), []);
  const summary = dashboard.summary;

  return (
    <section className="section" aria-labelledby="results-title">
      <SectionHeading
        eyebrow="02 / Results"
        title="What the simulated runs show."
        description={`${dashboard.metadata.n_runs.toLocaleString()} reproducible paired runs per strategy in the baseline, with every strategy seeing the same scenario within each run.`}
        id="results"
      />
      <div className="results-notice"><span>i</span><p>{dashboard.label}. Complete experiment: {dashboard.metadata.n_runs.toLocaleString()} baseline runs per strategy and {dashboard.metadata.condition_count?.toLocaleString()} market-condition cells of {dashboard.metadata.condition_runs_per_strategy?.toLocaleString()} runs per strategy.</p></div>
      <div className="chart-grid">
        <ChartPanel title="Mid-price with strategy quotes" subtitle={`One shared sample path · seed ${dashboard.metadata.sample_seed}`} className="chart-panel-large">
          <div className="chart-select-row">
            <label htmlFor="trace-strategy">Strategy overlay</label>
            <select id="trace-strategy" value={selectedStrategy} onChange={(event: ChangeEvent<HTMLSelectElement>) => setSelectedStrategy(event.target.value as StrategyName)}>
              {STRATEGIES.map((strategy) => <option key={strategy} value={strategy}>{STRATEGY_LABELS[strategy]}</option>)}
            </select>
          </div>
          <div className="chart-wrap chart-price">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trace} margin={{ top: 12, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#202b3a" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="step" name="Step" label={{ value: "Step", position: "insideBottom", offset: -2, fill: "#8492a6", fontSize: 10 }} tick={{ fill: "#8492a6", fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis domain={["auto", "auto"]} name="Simulated price" tick={{ fill: "#8492a6", fontSize: 11 }} tickLine={false} axisLine={false} width={55} />
                <Tooltip contentStyle={{ background: "#101824", border: "1px solid #263449", borderRadius: 10, color: "#e7edf6" }} labelStyle={{ color: "#9ba9bc" }} formatter={(value: number | string | (number | string)[]) => typeof value === "number" ? value.toFixed(3) : value} />
                <Legend wrapperStyle={{ color: "#9ba9bc", fontSize: 12 }} />
                <Line type="monotone" dataKey="quote_mid" name="Mid at quote time" stroke="#eef4ff" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="bid" name="Bid quote" stroke="#35d6b1" strokeWidth={1.5} dot={false} connectNulls={false} />
                <Line type="monotone" dataKey="ask" name="Ask quote" stroke="#c49aff" strokeWidth={1.5} dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>
        <ChartPanel title="Inventory path" subtitle="End-of-step position on the same sample run">
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trace} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#202b3a" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="step" name="Step" label={{ value: "Step", position: "insideBottom", offset: -2, fill: "#8492a6", fontSize: 10 }} tick={{ fill: "#8492a6", fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis name="Inventory (units)" tick={{ fill: "#8492a6", fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ background: "#101824", border: "1px solid #263449", borderRadius: 10, color: "#e7edf6" }} formatter={(value: number | string) => typeof value === "number" ? `${number(value)} units` : value} />
                <Line type="stepAfter" dataKey="inventory" name="Inventory" stroke="#35d6b1" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>
        <ChartPanel title="PnL distribution" subtitle="Final PnL from each Python-generated baseline run" className="chart-panel-large">
          <div className="chart-wrap chart-distribution">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histogram} margin={{ top: 12, right: 8, left: 0, bottom: 22 }}>
                <CartesianGrid stroke="#202b3a" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="bin" name="Final PnL (simulated units)" angle={-25} textAnchor="end" interval={1} tick={{ fill: "#8492a6", fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis name="Run count" allowDecimals={false} tick={{ fill: "#8492a6", fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ background: "#101824", border: "1px solid #263449", borderRadius: 10, color: "#e7edf6" }} formatter={(value: number | string) => typeof value === "number" ? [`${value} runs`, "Run count"] : value} />
                <Legend wrapperStyle={{ color: "#9ba9bc", fontSize: 12 }} />
                {STRATEGIES.map((strategy) => <Bar key={strategy} dataKey={strategy} name={strategyShort[strategy]} fill={strategyColors[strategy]} radius={[3, 3, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>
      </div>
      <div className="table-panel">
        <div className="panel-heading"><div><h3>Strategy comparison</h3><p>Summary fields are aggregated from the same Python run dataset.</p></div><span className="panel-tag">{dashboard.metadata.n_runs.toLocaleString()} RUNS / STRATEGY</span></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Strategy</th><th>Mean PnL</th><th>Median PnL</th><th>P05–P95 PnL</th><th>Spread capture</th><th>Inventory PnL</th><th>Mean fees</th><th>Sharpe mean / median</th><th>Sharpe P05–P95</th><th>Drawdown mean / median</th><th>Drawdown P05–P95</th><th>Fill rate</th><th>Profitable</th><th>Losing</th></tr></thead>
            <tbody>
              {summary.map((row: StrategySummary) => (
                <tr key={row.strategy}>
                  <td><span className="strategy-name"><i style={{ background: strategyColors[row.strategy] }} />{STRATEGY_LABELS[row.strategy]}</span></td>
                  <td className={row.mean_pnl >= 0 ? "positive" : "negative"}>{currency(row.mean_pnl)}</td>
                  <td>{currency(row.median_pnl)}</td>
                  <td>{currency(row.pnl_p05)} <span className="muted">to</span> {currency(row.pnl_p95)}</td>
                  <td>{currency(row.mean_spread_capture_pnl)}</td>
                  <td className={row.mean_inventory_pnl >= 0 ? "positive" : "negative"}>{currency(row.mean_inventory_pnl)}</td>
                  <td>{currency(row.mean_fees)}</td>
                  <td>{number(row.mean_sharpe, 2)} / {number(row.median_sharpe, 2)}</td>
                  <td>{number(row.sharpe_p05, 2)} to {number(row.sharpe_p95, 2)}</td>
                  <td>{currency(row.mean_max_drawdown)} / {currency(row.median_max_drawdown)}</td>
                  <td>{currency(row.max_drawdown_p05)} to {currency(row.max_drawdown_p95)}</td>
                  <td>{percent(row.mean_fill_rate)}</td>
                  <td>{percent(row.positive_pnl_rate)}</td>
                  <td>{percent(row.losing_pnl_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="table-footnote">*Sharpe is the engine’s horizon-scaled, non-annualized ratio. It is averaged across runs. Fill rate = executed fills / generated candidate order events. Positive simulated outcomes are not evidence of real-world profitability.</p>
      </div>
      <div className="results-insight">
        <span className="eyebrow">HOW TO READ THIS SAMPLE</span>
        {(() => {
          const lowestMean = [...summary].sort((a, b) => a.mean_pnl - b.mean_pnl)[0];
          const lowestInventory = [...summary].sort((a, b) => a.mean_abs_inventory - b.mean_abs_inventory)[0];
          return <p><b>{STRATEGY_LABELS[lowestMean.strategy]}</b> has the lowest baseline mean final PnL ({currency(lowestMean.mean_pnl)}). It also has mean absolute inventory of {number(lowestMean.mean_abs_inventory)} and mean drawdown of {currency(lowestMean.mean_max_drawdown)}. Strategy differences reflect the trade-off between spread capture, inventory exposure, adverse selection, and fees in this model. These are observations from the reproducible experiment, not a universal ranking. The lowest mean inventory belongs to <b>{STRATEGY_LABELS[lowestInventory.strategy]}</b>.</p>;
        })()}
      </div>
      <div className="condition-analysis">
        <div className="panel-heading">
          <div>
            <h3>Why performance changes by market condition</h3>
            <p>Baseline and stress grid: 1000 paired runs per strategy in each condition.</p>
          </div>
          <span className="panel-tag">PYTHON EXPERIMENT</span>
        </div>
        <div className="condition-grid">
          {dashboard.condition_summary
            .filter((row: ConditionSummary) => row.volatility === 0.10 || row.volatility === 0.35)
            .filter((row: ConditionSummary) => row.informed_share === 0.00 || row.informed_share === 0.25)
            .map((row: ConditionSummary) => (
              <article className="condition-card" key={row.condition + row.strategy}>
                <span>{row.volatility === 0.10 ? "Low" : "High"} volatility · {percent(row.informed_share)} informed</span>
                <b>{STRATEGY_LABELS[row.strategy]}</b>
                <strong className={row.mean_pnl >= 0 ? "positive" : "negative"}>{currency(row.mean_pnl)}</strong>
                <small>Mean PnL · {percent(row.positive_pnl_rate)} profitable · Sharpe {number(row.mean_sharpe, 2)}</small>
              </article>
            ))}
        </div>
        <div className="condition-explanation">
            {summary.map((row: StrategySummary) => (
              <p key={`why-${row.strategy}`}>
                <b>{STRATEGY_LABELS[row.strategy]}:</b>{" "}
                mean PnL {currency(row.mean_pnl)}, mean spread capture {currency(row.mean_spread_capture_pnl)},
                mean inventory PnL {currency(row.mean_inventory_pnl)}, and mean drawdown {currency(row.mean_max_drawdown)}.
                {" "}{row.strategy === "avellaneda_stoikov"
                  ? "Its adaptive reservation and spread improved mean PnL while keeping lower inventory and drawdown."
                  : row.strategy === "inventory_skewed"
                    ? "Its reservation-level adjustment reduced inventory exposure and drawdown, while lower spread capture and fewer executions reduced mean PnL."
                    : "Its fixed spread captured more than the inventory-skewed rule, but the symmetric quotes carried greater inventory and drawdown."}
              </p>
            ))}
            <p><b>Inventory sensitivity:</b> inventory-skewed and Avellaneda–Stoikov quoting adjust their reservation level as the position changes. This can reduce directional exposure and drawdowns, but it may reduce spread capture or create one-sided fill opportunities.</p>
          <p><b>Adverse selection:</b> informed traders preferentially hit quotes exposed to the next price move. Higher informed-share conditions reduce the benefit of wide or stale quotes and can hurt strategies that fail to widen enough or that accumulate inventory against the move.</p>
          <p><b>Volatility:</b> larger price moves increase inventory PnL and mark-to-mid risk. The Avellaneda–Stoikov spread can widen with volatility and risk aversion, while fixed symmetric quoting does not adapt. The exact winner in each cell is determined by the actual paired-run distribution and should be read together with drawdown and profitable-run rates.</p>
        </div>
        <div className="panel-heading sensitivity-heading">
          <div>
            <h3>Sensitivity analysis</h3>
            <p>Each row varies one parameter at 1,000 runs per strategy; all strategies stay paired within each run.</p>
          </div>
          <span className="panel-tag">VERIFIED JSON</span>
        </div>
        <div className="sensitivity-grid">
          {Array.from(new Set(dashboard.sensitivity_summary.map((row) => `${row.factor}|${row.level}`))).map((key) => {
            const [factor, levelText] = key.split("|");
            const level = Number(levelText);
            const rows = dashboard.sensitivity_summary.filter(
              (row: SensitivitySummary) => row.factor === factor && row.level === level,
            );
            const winner = [...rows].sort((a, b) => b.mean_pnl - a.mean_pnl)[0];
            const factorLabel: Record<string, string> = {
              adverse_selection: "Informed share",
              fee_per_fill: "Fee / fill",
              volatility: "Volatility",
              arrival_intensity: "Arrival rate",
            };
            const levelLabel = factor === "adverse_selection"
              ? percent(level)
              : level.toFixed(factor === "fee_per_fill" ? 3 : 2);
            return (
              <article className="sensitivity-card" key={key}>
                <span>{factorLabel[factor]} · {levelLabel}</span>
                <b>{STRATEGY_LABELS[winner.strategy]}</b>
                <strong className={winner.mean_pnl >= 0 ? "positive" : "negative"}>{currency(winner.mean_pnl)}</strong>
                <small>Mean PnL · {percent(winner.positive_pnl_rate)} profitable</small>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

type PlaygroundControls = Pick<MarketConfig, "volatility" | "riskAversion" | "arrivalRate" | "informedShare">;

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="range-control">
      <span><b>{label}</b><strong>{format(value)}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(Number(event.target.value))} />
      <small><span>{format(min)}</span><span>{format(max)}</span></small>
    </label>
  );
}

function PlaygroundSection({
  controls,
  onControlChange,
}: {
  controls: PlaygroundControls;
  onControlChange: (key: keyof PlaygroundControls, value: number) => void;
}) {
  const [seed, setSeed] = useState(73021);
  const [playgroundResults, setPlaygroundResults] = useState<Record<StrategyName, SimulationResult> | null>(null);
  const [lastSeed, setLastSeed] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const runSimulation = () => {
    setIsRunning(true);
    // The playground is intentionally small and synchronous: one shared
    // generated scenario is passed to all strategies for a fair comparison.
    const config: MarketConfig = { ...DEFAULT_CONFIG, ...controls, steps: 300 };
    const scenario = generateScenario(config, seed);
    setPlaygroundResults(simulateAllStrategies(config, scenario));
    setLastSeed(seed);
    setSeed((current) => current + 1);
    setIsRunning(false);
  };

  return (
    <section className="section" aria-labelledby="playground-title">
      <SectionHeading
        eyebrow="03 / Playground"
        title="Change the market. Re-run the strategies."
        description="Adjust the market assumptions and run a small browser-side simulation. All strategies share the same generated price path and order-flow tape for each run."
        id="playground"
      />
      <div className="playground-layout">
        <div className="playground-controls">
          <div className="playground-head"><div><span className="eyebrow">MODEL INPUTS</span><h3>Market conditions</h3></div><span className="live-indicator">BROWSER ENGINE</span></div>
          <RangeControl label="Price volatility" value={controls.volatility} min={0.05} max={0.6} step={0.01} format={(value) => value.toFixed(2)} onChange={(value) => onControlChange("volatility", value)} />
          <RangeControl label="Risk aversion" value={controls.riskAversion} min={0.01} max={0.2} step={0.005} format={(value) => value.toFixed(3)} onChange={(value) => onControlChange("riskAversion", value)} />
          <RangeControl label="Order arrival rate (A)" value={controls.arrivalRate} min={0.25} max={4} step={0.05} format={(value) => value.toFixed(2)} onChange={(value) => onControlChange("arrivalRate", value)} />
          <RangeControl label="Informed-trader share" value={controls.informedShare} min={0} max={0.45} step={0.01} format={percent} onChange={(value) => onControlChange("informedShare", value)} />
          <button className="button button-primary run-button" type="button" onClick={runSimulation} disabled={isRunning}>
            {isRunning ? "Running simulation…" : "Run browser simulation"} <span>↗</span>
          </button>
          <p className="control-note">One click runs all three strategies on one common random scenario. The seed increments for the next run.</p>
        </div>
        <div className="playground-output">
          {!playgroundResults ? (
            <div className="playground-empty"><div className="empty-mark">ƒ(x)</div><h3>Ready to simulate</h3><p>Move the controls and run the browser engine. Results will appear here, clearly marked as simulated.</p></div>
          ) : (
            <>
              <div className="output-heading"><div><span className="eyebrow">BROWSER RUN · SIMULATED</span><h3>Strategy outcomes</h3></div><span className="seed-tag">SEED {lastSeed}</span></div>
              <div className="playground-results-grid">
                {STRATEGIES.map((strategy) => {
                  const metrics = playgroundResults[strategy].metrics;
                  return (
                    <article className="play-result-card" key={strategy}>
                      <span className="play-result-name"><i style={{ background: strategyColors[strategy] }} />{STRATEGY_LABELS[strategy]}</span>
                      <strong className={metrics.final_pnl >= 0 ? "positive" : "negative"}>{currency(metrics.final_pnl)}</strong>
                      <div><span>Sharpe*</span><b>{number(metrics.sharpe, 2)}</b></div>
                      <div><span>Max drawdown</span><b>{currency(metrics.max_drawdown)}</b></div>
                      <div><span>Final inventory</span><b>{metrics.final_inventory}</b></div>
                      <div><span>Fill rate</span><b>{percent(metrics.fill_rate)}</b></div>
                    </article>
                  );
                })}
              </div>
              <p className="table-footnote">*Horizon-scaled, non-annualized. A different seed or market setting can change the ranking; this is one simulated path, not a performance forecast.</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function LimitationsSection() {
  const limitations = [
    ["Queue position", "The model does not simulate order-book depth, queue priority, or whether another participant fills ahead of us."],
    ["Latency", "Quotes update instantly at each simulation step. Real systems experience network, computation, and exchange latency."],
    ["Market impact", "Our own trades do not move the mid-price. Real orders can affect price and liquidity, especially at larger sizes."],
    ["Simplified order flow", "Orders are single-unit events with a stylized informed-trader rule; real flow is heterogeneous and clustered."],
    ["No calibration to a venue", "Parameters are illustrative rather than fitted to historical trades, order books, or exchange fees."],
    ["No execution infrastructure", "There is no exchange connection, live data, risk gateway, or real-money order execution."],
  ];
  return (
    <section className="section limitations-section" aria-labelledby="limitations-title">
      <SectionHeading
        eyebrow="04 / Limitations"
        title="What this model leaves out."
        description="The goal is a clear learning tool, not a realistic exchange simulator or production trading system."
        id="limitations"
      />
      <div className="limitations-grid">
        {limitations.map(([title, description], index) => (
          <article className="limitation-card" key={title}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{title}</h3><p>{description}</p></div></article>
        ))}
      </div>
      <div className="safety-note"><span>!</span><p><b>Research disclaimer.</b> All outputs are simulated and depend on simplified assumptions. They are not real-money performance, investment advice, or a recommendation to trade.</p></div>
    </section>
  );
}

function App() {
  const [controls, setControls] = useState<PlaygroundControls>({
    volatility: dashboard.config.volatility,
    riskAversion: dashboard.config.risk_aversion,
    arrivalRate: dashboard.config.arrival_rate,
    informedShare: dashboard.config.informed_share,
  });
  const [snapshotStrategy, setSnapshotStrategy] = useState<StrategyName>("avellaneda_stoikov");

  const updateControl = (key: keyof PlaygroundControls, value: number) => {
    setControls((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Market Making Lab home"><span className="brand-mark">M</span><span>MARKET MAKING <b>LAB</b></span></a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#overview">Overview</a><a href="#model">Model</a><a href="#results">Results</a><a href="#playground">Playground</a><a href="#limitations">Limitations</a>
        </nav>
        <div className="header-links"><a href={LIVE_DEMO_URL} target="_blank" rel="noreferrer">Live Demo ↗</a><a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub ↗</a><a href={RESUME_URL} target="_blank" rel="noreferrer">Resume ↗</a></div>
      </header>
      <main id="top">
        <OverviewSection
          controls={controls}
          snapshotStrategy={snapshotStrategy}
          onSnapshotStrategyChange={setSnapshotStrategy}
        />
        <ModelSection />
        <ResultsSection />
        <PlaygroundSection controls={controls} onControlChange={updateControl} />
        <LimitationsSection />
      </main>
      <footer className="site-footer">
        <a className="brand footer-brand" href="#top"><span className="brand-mark">M</span><span>MARKET MAKING <b>LAB</b></span></a>
        <p>Built for learning and interview discussion. Every displayed result comes from the Python experiment dataset or browser simulation code.</p>
        <div><a href={LIVE_DEMO_URL} target="_blank" rel="noreferrer">Live Demo</a><a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a><a href={RESUME_URL} target="_blank" rel="noreferrer">Resume</a><span>SIMULATED ONLY</span></div>
      </footer>
    </div>
  );
}

export default App;
