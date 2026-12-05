import { useMemo, useState } from "react";
import { api, type AgentRow } from "../api";
import { ActionTag, Empty, Panel, Seg } from "../components/ui";
import { fmtInt, human, toast, useFetch } from "../lib";

const ORDER = { OPEN: 0, HALF_OPEN: 1, CLOSED: 2 } as const;

export function Agents() {
  const { data, setData } = useFetch(() => api.breakers(), [], 3000);
  const [filter, setFilter] = useState<"all" | "risk">("risk");
  const [agent, setAgent] = useState("agent-rogue-01");
  const [count, setCount] = useState(20);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const a = [...(data?.agents ?? [])].sort(
      (x, y) => ORDER[x.state] - ORDER[y.state] || y.window_criticals - x.window_criticals || y.calls - x.calls,
    );
    return filter === "risk" ? a.filter((r) => r.state !== "CLOSED" || r.window_criticals > 0 || r.ever_tripped) : a;
  }, [data, filter]);

  const drill = async (mode: "trip" | "heal") => {
    setBusy(true);
    try {
      const r = await api.drill(agent, mode, count);
      setData(r.fleet);
      const st = r.fleet.agents.find((a) => a.agent_id === agent)?.state ?? "?";
      toast(`${r.audited} ${mode === "trip" ? "violating" : "clean"} calls from ${agent} → breaker ${st}`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const cfg = data?.config;
  const s = data?.summary;

  return (
    <>
      <div className="kpis" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))" }}>
        <Kpi label="Agents seen" v={fmtInt(s?.total_agents)} />
        <Kpi label="Quarantined (open)" v={fmtInt(s?.open)} d="every call halted" />
        <Kpi label="On probation" v={fmtInt(s?.half_open)} d={cfg ? `${cfg.probes} clean calls to close` : ""} />
        <Kpi label="Ever tripped" v={fmtInt(s?.ever_tripped)} d={`${fmtInt(s?.trips)} trips total`} />
        <Kpi label="Trip threshold" v={cfg ? `k = ${cfg.threshold}` : "—"} d={cfg ? `criticals in ${cfg.window} calls` : ""} />
      </div>

      <div className="grid g-side" style={{ alignItems: "start" }}>
        <Panel
          title="Fleet"
          sub={`${rows.length} agent builds`}
          actions={<Seg value={filter} onChange={setFilter} options={[{ v: "risk", label: "At risk" }, { v: "all", label: "All" }]} />}
          flush
        >
          {rows.length === 0 ? (
            <Empty title="No agent has a critical in its window">Run the drill on the right to watch a breaker trip.</Empty>
          ) : (
            <div style={{ maxHeight: "calc(100vh - 260px)", overflow: "auto" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Breaker</th>
                    <th style={{ width: 200 }}>Criticals in window</th>
                    <th className="num">Calls</th>
                    <th className="num">Halted</th>
                    <th>Last verdict</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <AgentTr key={r.agent_id} r={r} k={cfg?.threshold ?? 14} onPick={() => setAgent(r.agent_id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="col" style={{ gap: 18 }}>
          <Panel title="Breaker drill" sub="sends real calls through the pipeline">
            <div className="col" style={{ gap: 12 }}>
              <label className="field">
                <span>Agent build</span>
                <input className="input mono" value={agent} onChange={(e) => setAgent(e.target.value.replace(/[^A-Za-z0-9_\-:.]/g, ""))} />
              </label>
              <label className="field">
                <span>Calls to send</span>
                <input className="input num" type="number" min={1} max={600} value={count} onChange={(e) => setCount(Math.max(1, Math.min(600, Number(e.target.value) || 1)))} />
              </label>
              <div className="row">
                <button className="btn danger" disabled={busy || !agent} onClick={() => drill("trip")}>
                  Send violating calls
                </button>
                <button className="btn" disabled={busy || !agent} onClick={() => drill("heal")}>
                  Send clean calls
                </button>
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {cfg ? (
                  <>
                    Opens at {cfg.threshold} criticals. After {fmtInt(cfg.cooldown)} calls it moves to probation; {cfg.probes} clean calls close it, one
                    critical re-opens it.
                  </>
                ) : null}
              </p>
            </div>
          </Panel>
          <Panel title="Why k = 14">
            <p className="small" style={{ margin: 0, lineHeight: 1.6 }}>
              A healthy build produces a critical on roughly <b>2%</b> of calls. Over a {cfg?.window ?? 200}-call window that count is Binomial(
              {cfg?.window ?? 200}, 0.02), mean 4. The breaker opens at the smallest k where a healthy agent reaches k with probability ≤ 10⁻⁴, so
              false quarantines stay below one in ten thousand windows.
            </p>
            <p className="small muted" style={{ margin: "10px 0 0" }}>
              On the 100k replay this caught 16 of 16 rogue builds and quarantined 0 of 384 healthy ones.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, v, d }: { label: string; v: string; d?: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="v">{v}</div>
      {d && <div className="d">{d}</div>}
    </div>
  );
}

function AgentTr({ r, k, onPick }: { r: AgentRow; k: number; onPick: () => void }) {
  const pct = Math.min(1, r.window_criticals / k);
  return (
    <tr className="click" onClick={onPick} title="Use this agent in the drill">
      <td className="mono nowrap">{r.agent_id}</td>
      <td>
        <span className={`state ${r.state}`}>
          <i />
          {r.state === "HALF_OPEN" ? "PROBATION" : r.state}
        </span>
      </td>
      <td>
        <div className="row" style={{ gap: 8 }}>
          <div className="bar-track grow" style={{ height: 8 }}>
            <div className="bar-fill" style={{ width: `${pct * 100}%`, background: r.state === "OPEN" ? "var(--halt)" : pct > 0.6 ? "var(--escalate)" : "var(--ink-3)" }} />
          </div>
          <span className="num small" style={{ width: 44, textAlign: "right" }}>
            {r.window_criticals}/{k}
          </span>
        </div>
      </td>
      <td className="num">{fmtInt(r.calls)}</td>
      <td className="num">{fmtInt(r.halt)}</td>
      <td>
        <div className="row" style={{ gap: 6 }}>
          {r.last_action ? <ActionTag a={r.last_action} /> : "—"}
          <span className="small muted trunc" style={{ maxWidth: 180 }}>{r.last_categories.slice(0, 2).map(human).join(", ")}</span>
        </div>
      </td>
    </tr>
  );
}
