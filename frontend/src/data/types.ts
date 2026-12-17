import type { TraceRow, StrategyName } from "../simulation/engine";

export interface DashboardRun {
  run: number;
  seed: number;
  strategy: StrategyName;
  final_pnl: number;
  spread_capture_pnl: number;
  inventory_pnl: number;
  fees: number;
  fills: number;
  fill_rate: number;
  sharpe: number;
  max_drawdown: number;
  mean_abs_inventory: number;
}

export interface StrategySummary {
  strategy: StrategyName;
  runs: number;
  mean_pnl: number;
  median_pnl: number;
  std_pnl: number;
  pnl_p05: number;
  pnl_p95: number;
  positive_pnl_rate: number;
  losing_pnl_rate: number;
  break_even_pnl_rate: number;
  mean_spread_capture_pnl: number;
  mean_inventory_pnl: number;
  mean_fees: number;
  mean_sharpe: number;
  median_sharpe: number;
  std_sharpe: number;
  sharpe_p05: number;
  sharpe_p95: number;
  mean_max_drawdown: number;
  median_max_drawdown: number;
  std_max_drawdown: number;
  max_drawdown_p05: number;
  max_drawdown_p95: number;
  mean_fill_rate: number;
  mean_abs_inventory: number;
}

export interface ConditionSummary extends StrategySummary {
  condition: string;
  volatility: number;
  informed_share: number;
}

export interface ConditionRun extends DashboardRun {
  condition: string;
  volatility: number;
  informed_share: number;
}

export interface SensitivitySummary extends StrategySummary {
  factor: "adverse_selection" | "fee_per_fill" | "volatility" | "arrival_intensity";
  level: number;
}

export interface DashboardData {
  label: string;
  metadata: {
    n_runs: number;
    base_seed: number;
    sample_seed: number;
    dataset_type: string;
    strategies: StrategyName[];
    condition_count?: number;
    condition_runs_per_strategy?: number;
    method?: string;
  };
  config: {
    initial_mid: number;
    steps: number;
    dt: number;
    volatility: number;
    drift: number;
    arrival_rate: number;
    distance_decay: number;
    informed_share: number;
    fee_per_fill: number;
    inventory_limit: number;
    base_half_spread: number;
    inventory_skew: number;
    risk_aversion: number;
    regimes: unknown[];
  };
  summary: StrategySummary[];
  runs: DashboardRun[];
  condition_summary: ConditionSummary[];
  condition_runs?: ConditionRun[];
  sensitivity_summary: SensitivitySummary[];
  sample_traces: Record<StrategyName, TraceRow[]>;
}
