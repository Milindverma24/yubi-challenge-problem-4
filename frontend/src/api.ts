// Typed client for the FastAPI service in src/main.py.
// Shapes mirror the live payloads; fields the UI does not read are left out.

export type ActionName = "PASS" | "FLAG" | "ESCALATE" | "HALT";
export const ACTIONS: ActionName[] = ["PASS", "FLAG", "ESCALATE", "HALT"];
export const SEVERITIES = ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type SeverityName = (typeof SEVERITIES)[number];

/** Verdicts serialise IntEnums as numbers; summaries use names. Accept both. */
export function actionName(a: number | string | null | undefined): ActionName {
  if (typeof a === "number") return ACTIONS[a] ?? "PASS";
  const s = String(a ?? "PASS").toUpperCase();
  return (ACTIONS as string[]).includes(s) ? (s as ActionName) : "PASS";
}
export function severityName(s: number | string | null | undefined): SeverityName | null {
  if (s === null || s === undefined) return null;
  if (typeof s === "number") return SEVERITIES[s] ?? null;
  return (SEVERITIES as readonly string[]).includes(s) ? (s as SeverityName) : null;
}

export interface Violation {
  rule_id: string;
  category: string;
  severity: number | string;
  tier: string;
  utterance_idx: number | null;
  speaker: string | null;
  evidence: string;
  detail: string;
  confidence: number;
  deterministic: boolean;
}

export interface Verdict {
  call_id: string;
  agent_id: string;
  action: number | string;
  max_severity: number | string | null;
  violations: Violation[];
  halted_at_idx: number | null;
  utterances_audited: number;
  policy_version: string;
  latency_us: number;
  ledger_seq: number | null;
  ledger_hash: string | null;
}

export interface RecentRow {
  call_id: string;
  agent_id: string;
  action: ActionName;
  categories: string[];
  latency_us: number;
  ledger_seq: number;
}

export interface Metrics {
  calls: number;
  utterances: number;
  uptime_s: number;
  calls_per_s: number;
  actions: Partial<Record<ActionName, number>>;
  categories: Record<string, number>;
  tiers: Record<string, number>;
  latency_us: { p50: number; p95: number; p99: number; max: number };
  failures: number;
  breaker_open: Record<string, string>;
  breaker_trips: number;
  policy: string;
  policy_reloads: number;
  policy_last_error: string | null;
  ledger_length: number;
  ledger_head: string;
  queue: { submitted: number; completed: number; max_depth: number; depth: number; capacity: number };
  open_sessions: number;
  tier2_meta: Record<string, number>;
}

export interface SeriesPoint {
  ts: number;
  label: string;
  calls: number;
  PASS: number;
  FLAG: number;
  ESCALATE: number;
  HALT: number;
  p50_us: number;
  p95_us: number;
  p99_us: number;
}

export interface BreakerConfig {
  window: number;
  threshold: number;
  cooldown: number;
  probes: number;
  trips: number;
  ever_tripped: string[];
}
export interface BreakerSummary {
  total_agents: number;
  open: number;
  half_open: number;
  closed: number;
  ever_tripped: number;
  trips: number;
}
export interface AgentRow {
  agent_id: string;
  state: "OPEN" | "HALF_OPEN" | "CLOSED";
  window_criticals: number;
  window_len: number;
  since_open: number;
  probes: number;
  ever_tripped: boolean;
  calls: number;
  halt: number;
  escalate: number;
  flag: number;
  pass: number;
  last_action: ActionName | null;
  last_categories: string[];
}
export interface Fleet {
  config: BreakerConfig;
  summary: BreakerSummary;
  agents: AgentRow[];
}

export interface TrafficStatus {
  running: boolean;
  rate_cps: number;
  violation_rate: number;
  obfuscation_rate: number;
  rogue_share: number;
  generated: number;
}

export interface Overview {
  metrics: Metrics;
  series: SeriesPoint[];
  breakers_summary: BreakerSummary;
  breaker_config: BreakerConfig;
  traffic: TrafficStatus;
  benchmark: { running: boolean; phase: string; progress_pct: number; live_cps: number; has_report: boolean };
  ledger_summary: {
    segment_id: string;
    length: number;
    head: string;
    merkle_root: string;
    ok: boolean;
    first_bad_seq: number | null;
  };
  recent: RecentRow[];
}

export interface Utterance {
  idx: number;
  speaker: "agent" | "customer";
  text: string;
  t_offset_ms: number;
}
export interface Transcript {
  call_id: string;
  agent_id: string;
  product: string;
  call_type: string;
  started_at: string;
  utterances: Utterance[];
}
export interface Preset {
  key: string;
  title: string;
  tag: string;
  note: string;
  transcript: Transcript;
}

export interface TurnForensics {
  idx: number;
  speaker: string;
  t_offset_ms: number;
  text_redacted: string;
  lex_redacted: string;
  digits_redacted: string;
  normalized_changed: boolean;
  rate_quotes: number[];
  suppressed_vetoes: string[];
  fsm_events: string[];
  milestones_before: string[];
  milestones_after: string[];
  tier2_probs: Record<string, number> | null;
  decision_action: ActionName;
  session_halted: boolean;
  new_violations: Violation[];
}

export interface FsmRule {
  id: string;
  event?: string;
  requires?: string[];
  category: string;
  severity: string;
}
export interface Forensics {
  call_metadata: Record<string, unknown> & {
    product?: string;
    call_type?: string;
    started_at?: string;
    transcript_sha256?: string;
    simulator_scenario?: string;
    expected_labels?: string[];
    obfuscated?: boolean;
  };
  fsm_trace: [number, string][];
  fsm_final_milestones: string[];
  fsm_spec: { events: string[]; precedence: FsmRule[]; resets?: unknown[]; deadlines?: unknown[] };
  turns: TurnForensics[];
  call_level_violations: Violation[];
}

export interface VerdictDetail {
  verdict: Verdict;
  utterances: { idx: number; speaker: string; text: string }[];
  fsm_trace: [number, string][];
  forensics: Forensics | null;
}

export interface SessionState {
  call_id: string;
  agent_id: string;
  product: string;
  call_type: string;
  policy: string;
  strict_halt: boolean;
  utterances_seen: number;
  halted_at: number | null;
  fsm_trace: [number, string][];
  milestones: string[];
  turns: TurnForensics[];
}

export interface StreamDecision {
  call_id: string;
  utterance_idx: number;
  action: number;
  new_violations: Violation[];
  session_halted: boolean;
}

export interface InspectResult {
  redacted: string;
  lex: string;
  digits: string;
  token_count: number;
  checksums: { kind?: string; valid?: boolean; [k: string]: unknown }[];
  rate_quotes: number[];
  suppressed_vetoes: string[];
  fsm_events_detected: string[];
  tier1_violations: Violation[];
  tier2_violations: Violation[];
  tier2_probs: Record<string, number> | null;
  tier2_thresholds: Record<string, number>;
  combined_action: ActionName;
  latency_us: number;
}

export interface LedgerEntry {
  seq: number;
  prev_hash: string;
  entry_hash: string;
  payload: {
    call_id: string;
    agent_id: string;
    action: string | number;
    max_severity: string | number | null;
    halted_at_idx: number | null;
    utterances_audited: number;
    policy_version: string;
    transcript_sha256: string;
    violations: { rule_id?: string; category: string; severity?: string; utterance_idx?: number | null }[];
  };
}
export interface LedgerPage {
  segment_id: string;
  total_entries: number;
  filtered_total: number;
  head: string;
  merkle_root: string;
  entries: LedgerEntry[];
}
export interface MerkleProof {
  seq: number;
  call_id: string;
  entry_hash: string;
  merkle_root: string;
  tree_size: number;
  verified: boolean;
  proof: { level: number; side: "L" | "R"; sibling_hash: string }[];
}
export interface TamperResult {
  tampered_seq: number;
  call_id: string;
  detected: boolean;
  first_bad_seq: number | null;
  original_action: string;
  forged_action: string;
  original_hash: string;
  recomputed_hash: string;
}

export interface PolicyInfo {
  id: string;
  version: string;
  digest: string;
  reload_count: number;
  last_error: string | null;
  derived_breaker_threshold: number;
  yaml_text: string;
  model_version: string;
  classifier_meta: Record<string, number>;
  concept_gazetteer: Record<string, number>;
  compiled_summary: {
    enforcement: Record<string, number | null>;
    calling_hours: { timezone_offset_minutes: number; start_hour: number; end_hour: number; call_types: string[] };
    products: Record<string, { min_rate: number; max_rate: number; quotes_allowed: boolean }>;
    lexical_rules: { id: string; category: string; severity: string; phrase_count: number; phrases: string[]; negatable: boolean }[];
    fsm: { events: Record<string, { speaker: string; pattern_count: number }>; precedence: FsmRule[] };
    semantic_labels: {
      label: string;
      category: string;
      severity: string;
      speaker: string;
      pinned_threshold: number | null;
      effective_threshold: number;
      calib_recall: number;
    }[];
  };
}

export interface CategoryScore {
  precision: number;
  recall: number;
  f1: number;
  support: number;
  fp: number;
}
export interface RunStats {
  calls: number;
  utterances: number;
  end_to_end_wall_s: number;
  audit_wall_s: number;
  throughput_calls_per_s: number;
  latency_us_per_call: { p50: number; p95: number; p99: number; p99_9: number; max: number };
  dropped_audits: number;
  engine_failures: number;
  ledger_all_chains_valid: boolean;
  ledger_global_merkle_root: string;
  actions: Partial<Record<ActionName, number>>;
  violations_by_tier: Record<string, number>;
  breaker_trips: number;
  breaker?: { agents: number; rogue_agents: number; rogue_quarantined: number; healthy_quarantined: number };
  per_category: Record<string, CategoryScore>;
  macro_f1: number;
  micro_precision: number;
  micro_recall: number;
  clean_calls: number;
  clean_calls_flagged: number;
}
export interface BenchmarkReport {
  environment: { python: string; platform: string; cpu_count: number; worker_processes: number; seed: number; policy_version: string };
  day_replay: RunStats;
  heldout_adversarial: RunStats;
  burst?: { burst_calls: number; completed: number; dropped: number; drain_s: number; headroom_vs_50cps_peak: number; max_queue_depth: number; queue_capacity: number };
  streaming_batch_parity?: { calls: number; mismatches: number };
  tier2_calibration_heldout?: {
    samples: number;
    top1_accuracy: number;
    ece: number;
    reliability: { bin: string; n: number; mean_confidence: number; accuracy: number }[];
  };
  ledger_tamper_drill?: { entries: number; tampered_seq: number; detected: boolean; first_bad_seq: number | null };
  total_runtime_s?: number;
  sample_data_audit?: { calls: number; exact_match: number; precision: number; recall: number };
}
export interface BenchmarkStatus {
  running: boolean;
  phase: string;
  completed: number;
  total: number;
  progress_pct: number;
  elapsed_s: number;
  live_cps: number;
  error: string | null;
  report: BenchmarkReport | null;
  report_source: string | null;
}

// --------------------------------------------------------------------------- //

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

const get = <T,>(p: string) => request<T>("GET", p);
const post = <T,>(p: string, b: unknown = {}) => request<T>("POST", p, b);

export const api = {
  overview: () => get<Overview>("/v1/overview"),
  recent: (limit = 100, action = "", q = "") =>
    get<RecentRow[]>(`/v1/verdicts/recent?limit=${limit}&action=${encodeURIComponent(action)}&q=${encodeURIComponent(q)}`),
  verdict: (id: string) => get<VerdictDetail>(`/v1/verdicts/${encodeURIComponent(id)}`),
  audit: (t: Transcript) => post<Verdict>("/v1/audit", t),
  parity: (t: Transcript) =>
    post<{ equal: boolean; batch_action: string; stream_action: string; diff_count: number; latency_batch_us: number; latency_stream_us: number }>(
      "/v1/audit/parity",
      t,
    ),
  inspect: (text: string, speaker: string, product: string, call_type: string) =>
    post<InspectResult>("/v1/inspect/utterance", { text, speaker, product, call_type }),
  presets: () => get<Preset[]>("/v1/presets"),
  openSession: (meta: Omit<Transcript, "utterances">, strict_halt = true) =>
    post<{ call_id: string; policy: string; strict_halt: boolean }>("/v1/sessions", { ...meta, strict_halt }),
  feed: (id: string, u: Utterance) => post<StreamDecision>(`/v1/sessions/${encodeURIComponent(id)}/utterances`, u),
  session: (id: string) => get<SessionState>(`/v1/sessions/${encodeURIComponent(id)}`),
  closeSession: (id: string) => post<Verdict>(`/v1/sessions/${encodeURIComponent(id)}/close`),
  dropSession: (id: string) => request<unknown>("DELETE", `/v1/sessions/${encodeURIComponent(id)}`),
  breakers: () => get<Fleet>("/v1/breakers"),
  drill: (agent_id: string, mode: "trip" | "heal", count: number) =>
    post<{ audited: number; actions: Record<ActionName, number>; fleet: Fleet }>("/v1/breakers/drill", { agent_id, mode, count }),
  ledger: (limit: number, offset: number, action = "", q = "") =>
    get<LedgerPage>(`/v1/ledger/entries?limit=${limit}&offset=${offset}&action=${encodeURIComponent(action)}&q=${encodeURIComponent(q)}`),
  ledgerVerify: () => get<{ ok: boolean; first_bad_seq: number | null; length: number; head: string; merkle_root: string }>("/v1/ledger/verify"),
  proof: (seq: number) => get<MerkleProof>(`/v1/ledger/proof/${seq}`),
  tamper: (seq?: number) => post<TamperResult>("/v1/ledger/tamper-drill", seq === undefined ? {} : { seq }),
  checkpoint: () => post<{ segment: string; length: number; head: string; hmac_sha256: string }>("/v1/ledger/checkpoint"),
  policy: () => get<PolicyInfo>("/v1/policy"),
  validatePolicy: (yaml_text: string) =>
    post<{ valid: boolean; id?: string; error?: string; derived_breaker_threshold?: number }>("/v1/policy/validate", { yaml_text }),
  publishPolicy: (yaml_text: string) =>
    post<{ published: boolean; policy: string; reload_count: number; last_error: string | null }>("/v1/policy/publish", { yaml_text }),
  resetPolicy: () => post<{ reset: boolean; policy: string; last_error: string | null }>("/v1/policy/reset"),
  simulate: (n: number, violation_rate: number, family: string, obfuscation_rate: number) =>
    post<{ audited: number; seconds: number; actions: Record<ActionName, number> }>(
      `/v1/simulate?n=${n}&violation_rate=${violation_rate}&family=${family}&obfuscation_rate=${obfuscation_rate}`,
    ),
  trafficStart: (cfg: Partial<TrafficStatus>) => post<TrafficStatus>("/v1/traffic/start", cfg),
  trafficStop: () => post<TrafficStatus>("/v1/traffic/stop"),
  benchmark: () => get<BenchmarkStatus>("/v1/benchmark/report"),
  runBenchmark: (calls: number, eval_calls: number, burst_calls: number) =>
    post<BenchmarkStatus>("/v1/benchmark/run", { calls, eval_calls, burst_calls }),
};
