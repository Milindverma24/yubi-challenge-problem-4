import { useState } from "react";
import { api, type Overview as OV, type RecentRow } from "../api";
import { LatencyLines, VerdictTimeline } from "../components/charts";
import { ActionMix, ActionTag, BarList, Empty, Panel, Seg, Slider } from "../components/ui";
import { CATEGORY_HELP, fmtDur, fmtInt, fmtPct, fmtUs, human, TIER_LABEL, toast } from "../lib";

export function Overview({ data, openCall }: { data: OV | null; openCall: (id: string) => void }) {
  if (!data) return <div className="muted">Connecting to the auditor…</div>;
  const m = data.metrics;
  const halts = m.actions.HALT ?? 0;
  const cats = Object.entries(m.categories).sort((a, b) => b[1] - a[1]);
  const tiers = Object.entries(m.tiers).sort((a, b) => b[1] - a[1]);
  const lastMin = data.series.reduce((s, p) => s + p.calls, 0);

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <div className="label">Calls audited</div>
          <div className="v">{fmtInt(m.calls)}</div>
          <div className="d">{fmtInt(lastMin)} in the last minute · up {fmtDur(m.uptime_s)}</div>
        </div>
        <div className="kpi">
          <div className="label">Halted</div>
          <div className="v">
            {fmtInt(halts)}
            <small>{m.calls ? fmtPct(halts / m.calls) : ""}</small>
          </div>
          <div className="d">{fmtInt(m.actions.ESCALATE ?? 0)} escalated · {fmtInt(m.actions.FLAG ?? 0)} flagged</div>
        </div>
        <div className="kpi">
          <div className="label">Audit latency p50</div>
          <div className="v">{fmtUs(m.latency_us.p50)}</div>
          <div className="d">p99 {fmtUs(m.latency_us.p99)} per call</div>
        </div>
        <div className="kpi">
          <div className="label">Queue</div>
          <div className="v">
            {fmtInt(m.queue.depth)}
            <small>/ {fmtInt(m.queue.capacity)}</small>
          </div>
          <div className="d">
            {m.queue.submitted - m.queue.completed - m.queue.depth > 0 ? "in flight" : "0 dropped"} · peak {fmtInt(m.queue.max_depth)}
          </div>
        </div>
        <div className="kpi">
          <div className="label">Agents quarantined</div>
          <div className="v">
            {fmtInt(data.breakers_summary.open)}
            <small>/ {fmtInt(data.breakers_summary.total_agents)}</small>
          </div>
          <div className="d">
            trips at k = {data.breaker_config.threshold} in {data.breaker_config.window} calls
          </div>
        </div>
        <div className="kpi">
          <div className="label">Ledger</div>
          <div className="v">{fmtInt(data.ledger_summary.length)}</div>
          <div className="d" style={{ color: data.ledger_summary.ok ? undefined : "var(--halt-ink)" }}>
            {data.ledger_summary.ok ? "chain verified" : `broken at #${data.ledger_summary.first_bad_seq}`}
            {m.failures > 0 ? ` · ${m.failures} engine failures` : ""}
          </div>
        </div>
      </div>

      <div className="grid g-main">
        <Panel title="Verdicts per second" sub="last 60 s, stacked by action">
          {lastMin === 0 ? (
            <Empty title="No traffic in the last minute">Start the traffic generator or run a batch to see verdicts arrive.</Empty>
          ) : (
            <VerdictTimeline series={data.series} />
          )}
          <div style={{ marginTop: 14 }}>
            <ActionMix counts={m.actions} />
          </div>
        </Panel>
        <TrafficPanel status={data.traffic} />
      </div>

      <div className="grid g-3">
        <Panel title="Audit latency" sub="per call, per second">
          <LatencyLines series={data.series} />
          <div className="legend" style={{ marginTop: 8 }}>
            <span><i className="line" style={{ background: "var(--s1)" }} />p50</span>
            <span><i className="line" style={{ background: "var(--s2)" }} />p99</span>
          </div>
        </Panel>
        <Panel title="Violations by category" sub={`${fmtInt(cats.reduce((s, c) => s + c[1], 0))} total`}>
          {cats.length === 0 ? (
            <Empty title="Nothing caught yet" />
          ) : (
            <BarList rows={cats.slice(0, 9).map(([k, v]) => ({ key: k, label: human(k), value: v, hint: CATEGORY_HELP[k] }))} />
          )}
        </Panel>
        <Panel title="Which layer caught it" sub="violations by detector">
          {tiers.length === 0 ? (
            <Empty title="Nothing caught yet" />
          ) : (
            <BarList rows={tiers.map(([k, v]) => ({ key: k, label: TIER_LABEL[k] ?? k, value: v }))} color="var(--s1)" />
          )}
          <p className="small muted" style={{ margin: "14px 0 0" }}>
            Deterministic rules decide first. The classifier only adds paraphrase recall; on its own it escalates criticals to a human instead
            of hanging up unless p ≥ 0.97.
          </p>
        </Panel>
      </div>

      <Panel title="Latest verdicts" sub="click a row for the full trace" flush>
        <RecentTable rows={data.recent.slice(0, 14)} openCall={openCall} />
      </Panel>
    </>
  );
}

export function RecentTable({ rows, openCall }: { rows: RecentRow[]; openCall: (id: string) => void }) {
  if (!rows.length) return <Empty title="No calls audited yet" />;
  return (
    <div className="scroll">
      <table className="tbl">
        <thead>
          <tr>
            <th>Call</th>
            <th>Agent</th>
            <th>Verdict</th>
            <th>Findings</th>
            <th className="num">Latency</th>
            <th className="num">Ledger #</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.call_id} className="click" onClick={() => openCall(r.call_id)}>
              <td className="mono">{r.call_id}</td>
              <td className="mono ink2">{r.agent_id}</td>
              <td><ActionTag a={r.action} /></td>
              <td className="ink2">{r.categories.length ? r.categories.map(human).join(", ") : <span className="muted">—</span>}</td>
              <td className="num">{fmtUs(r.latency_us)}</td>
              <td className="num muted">{r.ledger_seq}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrafficPanel({ status }: { status: OV["traffic"] }) {
  const [mode, setMode] = useState<"stream" | "batch">("stream");
  const [rate, setRate] = useState(20);
  // Stream default mirrors the replay (3% of calls violate on healthy builds) so only rogue
  // builds trip their breakers; batch defaults higher to make detections easy to browse.
  const [svr, setSvr] = useState(0.03);
  const [vr, setVr] = useState(0.25);
  const [obf, setObf] = useState(0.35);
  const [rogue, setRogue] = useState(0.08);
  const [n, setN] = useState(500);
  const [fam, setFam] = useState("heldout");
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      await api.trafficStart({ rate_cps: rate, violation_rate: svr, obfuscation_rate: obf, rogue_share: rogue });
      toast(`Streaming ${rate} calls/s`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    await api.trafficStop();
    toast("Traffic stopped");
  };
  const batch = async () => {
    setBusy(true);
    try {
      const r = await api.simulate(n, vr, fam, obf);
      toast(`Audited ${r.audited} calls in ${r.seconds}s — ${r.actions.HALT} halted, ${r.actions.ESCALATE} escalated`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Synthetic traffic"
      sub={status.running ? `running · ${fmtInt(status.generated)} sent` : "idle"}
      actions={<Seg value={mode} onChange={setMode} options={[{ v: "stream", label: "Stream" }, { v: "batch", label: "Batch" }]} />}
    >
      <div className="col" style={{ gap: 14 }}>
        {mode === "stream" ? (
          <>
            <Slider label="Rate (calls / second)" value={rate} min={1} max={200} step={1} onChange={setRate} />
            <Slider label="Violating calls, healthy builds" value={svr} min={0} max={0.5} step={0.01} onChange={setSvr} format={(v) => fmtPct(v, 0)} />
            <Slider label="Obfuscated violations" value={obf} min={0} max={1} step={0.05} onChange={setObf} format={(v) => fmtPct(v, 0)} />
            <Slider label="Rogue builds (≥45% violating)" value={rogue} min={0} max={0.5} step={0.01} onChange={setRogue} format={(v) => fmtPct(v, 0)} />
            <div className="row">
              {status.running ? (
                <button className="btn danger" onClick={stop}>Stop stream</button>
              ) : (
                <button className="btn primary" onClick={start} disabled={busy}>Start stream</button>
              )}
              <span className="small muted">Peak spec is 50 calls/s.</span>
            </div>
          </>
        ) : (
          <>
            <Slider label="Calls" value={n} min={50} max={5000} step={50} onChange={setN} format={fmtInt} />
            <Slider label="Share of calls with a violation" value={vr} min={0} max={1} step={0.05} onChange={setVr} format={(v) => fmtPct(v, 0)} />
            <Slider label="Obfuscated violations" value={obf} min={0} max={1} step={0.05} onChange={setObf} format={(v) => fmtPct(v, 0)} />
            <label className="field">
              <span>Phrasings</span>
              <Seg
                value={fam}
                onChange={setFam}
                options={[
                  { v: "heldout", label: "Held out" },
                  { v: "train", label: "Training" },
                  { v: "all", label: "All" },
                ]}
              />
            </label>
            <div className="row">
              <button className="btn primary" onClick={batch} disabled={busy}>
                {busy ? "Auditing…" : `Audit ${fmtInt(n)} calls`}
              </button>
              <span className="small muted">Held-out phrasings were never seen in training.</span>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
