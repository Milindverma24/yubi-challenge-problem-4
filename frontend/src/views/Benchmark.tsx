import { useState } from "react";
import { api, type BenchmarkReport, type RunStats } from "../api";
import { Reliability } from "../components/charts";
import { ActionMix, Empty, Panel, Slider } from "../components/ui";
import { fmt, fmtInt, fmtPct, fmtUs, human, TIER_LABEL, toast, useFetch } from "../lib";

export function Benchmark() {
  const [calls, setCalls] = useState(5000);
  const [evalCalls, setEvalCalls] = useState(2000);
  const st = useFetch(() => api.benchmark(), [], 1500);
  const s = st.data;
  const r = s?.report ?? null;

  const run = async () => {
    try {
      await api.runBenchmark(calls, evalCalls, 1000);
      toast("Benchmark started");
      st.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <>
      <section className="panel">
        <div className="panel-b row wrap" style={{ gap: 24, alignItems: "flex-end" }}>
          <div style={{ minWidth: 260 }}>
            <div className="label">Showing</div>
            <div style={{ fontSize: 15, fontWeight: 500, marginTop: 6 }}>
              {r ? s?.report_source === "disk" ? <>Last <code>make run</code> report</> : "In-app run" : "No report yet"}
            </div>
            {r && (
              <div className="small muted" style={{ marginTop: 2 }}>
                {r.environment.platform.split("-with")[0]} · {r.environment.cpu_count} CPUs · Python {r.environment.python} · seed {r.environment.seed}
              </div>
            )}
          </div>
          <div className="grow" />
          <div style={{ width: 220 }}>
            <Slider label="Replay calls" value={calls} min={500} max={50000} step={500} onChange={setCalls} format={fmtInt} />
          </div>
          <div style={{ width: 220 }}>
            <Slider label="Held-out adversarial calls" value={evalCalls} min={200} max={20000} step={200} onChange={setEvalCalls} format={fmtInt} />
          </div>
          <button className="btn primary" onClick={run} disabled={s?.running}>
            {s?.running ? "Running…" : "Run here"}
          </button>
        </div>
        {s?.running && (
          <div style={{ padding: "0 16px 14px" }}>
            <div className="row sp small" style={{ marginBottom: 6 }}>
              <span>{s.phase.replace(/_/g, " ")}</span>
              <span className="num muted">
                {fmtInt(s.completed)} / {fmtInt(s.total)} · {fmtInt(s.live_cps)} calls/s
              </span>
            </div>
            <div className="progress">
              <div style={{ width: `${s.progress_pct}%` }} />
            </div>
          </div>
        )}
        {s?.error && <div className="note bad" style={{ margin: "0 16px 14px" }}>{s.error}</div>}
      </section>

      {!r ? (
        <Panel title="Report">
          <Empty title="No benchmark report found">Run <code>make run</code>, or start a smaller run here.</Empty>
        </Panel>
      ) : (
        <Report r={r} />
      )}
    </>
  );
}

function Report({ r }: { r: BenchmarkReport }) {
  const d = r.day_replay;
  const h = r.heldout_adversarial;
  const cats = Array.from(new Set([...Object.keys(d.per_category), ...Object.keys(h.per_category)])).sort();
  return (
    <>
      <div className="kpis">
        <K label="Replay throughput" v={fmtInt(d.throughput_calls_per_s)} unit="calls/s" d={`${fmtInt(d.calls)} calls in ${fmt(d.audit_wall_s, 1)}s`} />
        <K label="Latency p50 / p99" v={fmtUs(d.latency_us_per_call.p50)} d={`p99 ${fmtUs(d.latency_us_per_call.p99)} · p99.9 ${fmtUs(d.latency_us_per_call.p99_9)}`} />
        <K label="Clean calls flagged" v={fmtInt(d.clean_calls_flagged)} unit={`/ ${fmtInt(d.clean_calls)}`} d="false-alarm count on the replay" />
        <K label="Dropped audits" v={fmtInt(d.dropped_audits)} d={`${fmtInt(d.engine_failures)} engine failures`} />
        <K
          label="Rogue agents caught"
          v={d.breaker ? `${d.breaker.rogue_quarantined}/${d.breaker.rogue_agents}` : "—"}
          d={d.breaker ? `${d.breaker.healthy_quarantined} of ${d.breaker.agents - d.breaker.rogue_agents} healthy quarantined` : ""}
        />
        <K label="Held-out macro-F1" v={fmt(h.macro_f1, 3)} d={`precision ${fmt(h.micro_precision, 3)} · recall ${fmt(h.micro_recall, 3)}`} />
      </div>

      <div className="grid g-2">
        <RunPanel title="100k-call day replay" sub="3% violating calls, 4% rogue agent builds" s={d} />
        <RunPanel title="Held-out adversarial" sub="unseen phrasings, 60% violating, half obfuscated" s={h} />
      </div>

      <div className="grid g-main" style={{ alignItems: "start" }}>
        <Panel title="Per-category detection" sub="precision · recall · F1" flush>
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="num">Replay P</th>
                  <th className="num">Replay R</th>
                  <th className="num" style={{ borderRight: "1px solid var(--rule)" }}>n</th>
                  <th className="num">Held-out P</th>
                  <th className="num">Held-out R</th>
                  <th className="num">F1</th>
                  <th className="num">n</th>
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => {
                  const a = d.per_category[c];
                  const b = h.per_category[c];
                  return (
                    <tr key={c}>
                      <td>{human(c)}</td>
                      <Cell v={a?.precision} />
                      <Cell v={a?.recall} />
                      <td className="num muted" style={{ borderRight: "1px solid var(--rule)" }}>{fmtInt(a?.support)}</td>
                      <Cell v={b?.precision} />
                      <Cell v={b?.recall} />
                      <Cell v={b?.f1} />
                      <td className="num muted">{fmtInt(b?.support)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ margin: 0, padding: "10px 12px", borderTop: "1px solid var(--rule)" }}>
            Values below 0.90 are marked. Synthetic data; generator and detectors share an author, so treat these as an upper bound.
          </p>
        </Panel>

        <div className="col" style={{ gap: 18 }}>
          {r.tier2_calibration_heldout && (
            <Panel title="Classifier calibration" sub={`ECE ${fmt(r.tier2_calibration_heldout.ece, 3)} on unseen phrasings`}>
              <Reliability bins={r.tier2_calibration_heldout.reliability} />
              <p className="tiny muted" style={{ margin: "6px 0 0" }}>
                Dots on the dashed line are perfectly calibrated. Dot area is the number of samples in the bin.
              </p>
            </Panel>
          )}
          <Panel title="Invariant checks">
            <table className="tbl">
              <tbody>
                <Check ok={!!r.burst && r.burst.dropped === 0} label="Burst absorbed" v={r.burst ? `${fmtInt(r.burst.burst_calls)} calls in ${fmt(r.burst.drain_s, 2)}s · ${fmt(r.burst.headroom_vs_50cps_peak, 0)}× peak headroom` : "—"} />
                <Check ok={!!r.streaming_batch_parity && r.streaming_batch_parity.mismatches === 0} label="Streaming = batch" v={r.streaming_batch_parity ? `${r.streaming_batch_parity.mismatches} mismatches in ${r.streaming_batch_parity.calls}` : "—"} />
                <Check ok={!!r.ledger_tamper_drill?.detected} label="Tamper detected" v={r.ledger_tamper_drill ? `forged #${r.ledger_tamper_drill.tampered_seq}, caught at #${r.ledger_tamper_drill.first_bad_seq}` : "—"} />
                <Check ok={d.ledger_all_chains_valid && h.ledger_all_chains_valid} label="Ledger chains valid" v={`root ${d.ledger_global_merkle_root.slice(0, 12)}…`} />
                {r.sample_data_audit && (
                  <Check ok={r.sample_data_audit.precision >= 0.99} label="Shipped sample data" v={`${r.sample_data_audit.exact_match}/${r.sample_data_audit.calls} exact · P ${fmt(r.sample_data_audit.precision, 3)} R ${fmt(r.sample_data_audit.recall, 3)}`} />
                )}
              </tbody>
            </table>
          </Panel>
        </div>
      </div>
    </>
  );
}

function K({ label, v, unit, d }: { label: string; v: string; unit?: string; d?: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="v">
        {v}
        {unit && <small>{unit}</small>}
      </div>
      {d && <div className="d">{d}</div>}
    </div>
  );
}

function Cell({ v }: { v: number | undefined }) {
  if (v === undefined) return <td className="num muted">—</td>;
  return (
    <td className="num" style={v < 0.9 ? { color: "var(--halt-ink)", fontWeight: 500 } : undefined}>
      {v.toFixed(3)}
    </td>
  );
}

function Check({ ok, label, v }: { ok: boolean; label: string; v: string }) {
  return (
    <tr>
      <td style={{ width: 70 }}>
        <span className={`tag ${ok ? "PASS" : "HALT"}`}>{ok ? "PASS" : "FAIL"}</span>
      </td>
      <td>{label}</td>
      <td className="small ink2 right">{v}</td>
    </tr>
  );
}

function RunPanel({ title, sub, s }: { title: string; sub: string; s: RunStats }) {
  const tiers = Object.entries(s.violations_by_tier).sort((a, b) => b[1] - a[1]);
  return (
    <Panel title={title} sub={sub}>
      <div className="col" style={{ gap: 14 }}>
        <ActionMix counts={s.actions} />
        <dl className="kv small">
          <dt>Calls · turns</dt>
          <dd className="num">{fmtInt(s.calls)} · {fmtInt(s.utterances)}</dd>
          <dt>Throughput</dt>
          <dd className="num">{fmtInt(s.throughput_calls_per_s)} calls/s (wall {fmt(s.end_to_end_wall_s, 1)}s incl. generation)</dd>
          <dt>Latency p50 / p95 / p99</dt>
          <dd className="num">
            {fmtUs(s.latency_us_per_call.p50)} / {fmtUs(s.latency_us_per_call.p95)} / {fmtUs(s.latency_us_per_call.p99)}
          </dd>
          <dt>Micro precision / recall</dt>
          <dd className="num">{fmtPct(s.micro_precision)} / {fmtPct(s.micro_recall)}</dd>
          <dt>Clean calls flagged</dt>
          <dd className="num">{fmtInt(s.clean_calls_flagged)} of {fmtInt(s.clean_calls)}</dd>
          <dt>Violations by layer</dt>
          <dd className="small">{tiers.map(([k, v]) => `${TIER_LABEL[k] ?? k} ${fmtInt(v)}`).join(" · ")}</dd>
          <dt>Breaker trips</dt>
          <dd className="num">{fmtInt(s.breaker_trips)}</dd>
        </dl>
      </div>
    </Panel>
  );
}
