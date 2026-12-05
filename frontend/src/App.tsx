import { useCallback, useEffect, useState } from "react";
import { CallDrawer } from "./components/call";
import { short, useOverview, useToast } from "./lib";
import { Agents } from "./views/Agents";
import { Benchmark } from "./views/Benchmark";
import { Calls } from "./views/Calls";
import { Inspector } from "./views/Inspector";
import { Ledger } from "./views/Ledger";
import { LiveCall } from "./views/LiveCall";
import { Overview } from "./views/Overview";
import { Policy } from "./views/Policy";

type Route = "overview" | "live" | "calls" | "inspect" | "agents" | "ledger" | "policy" | "benchmark";

const NAV: { sec: string; items: { id: Route; label: string; title: string; crumb: string }[] }[] = [
  {
    sec: "Monitor",
    items: [
      { id: "overview", label: "Overview", title: "Overview", crumb: "Live traffic across every agent build" },
      { id: "calls", label: "Calls", title: "Calls", crumb: "Every audited call, newest first" },
      { id: "agents", label: "Agents", title: "Agents", crumb: "Per-build circuit breakers" },
    ],
  },
  {
    sec: "Investigate",
    items: [
      { id: "live", label: "Live call", title: "Live call", crumb: "Stream a call turn by turn and watch the auditor decide" },
      { id: "inspect", label: "Inspector", title: "Inspector", crumb: "Run one utterance through every detector" },
      { id: "ledger", label: "Ledger", title: "Audit ledger", crumb: "Hash-chained, PII-free record of every verdict" },
    ],
  },
  {
    sec: "Configure",
    items: [
      { id: "policy", label: "Policy", title: "Policy", crumb: "Rules, bands and thresholds — hot reloaded" },
      { id: "benchmark", label: "Benchmark", title: "Benchmark", crumb: "100k-call replay and held-out adversarial results" },
    ],
  },
];
const ALL = NAV.flatMap((s) => s.items);

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, "") as Route;
  return ALL.some((i) => i.id === h) ? h : "overview";
}

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [callId, setCallId] = useState<string | null>(null);
  const { data, conn } = useOverview();
  const t = useToast();

  useEffect(() => {
    const on = () => {
      setRoute(readRoute());
      setCallId(null);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.metaKey || e.ctrlKey || e.altKey || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const n = Number(e.key);
      if (n >= 1 && n <= ALL.length) window.location.hash = `/${ALL[n - 1].id}`;
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const openCall = useCallback((id: string) => setCallId(id), []);
  const closeCall = useCallback(() => setCallId(null), []);
  const cur = ALL.find((i) => i.id === route)!;
  const m = data?.metrics;
  const open = data?.breakers_summary.open ?? 0;

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <div className="brand-mark">
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
              <rect x="0.5" y="0.5" width="21" height="21" rx="3" fill="none" stroke="#f4f3ee" />
              <path d="M5 11h3l1.6-4.5 2.8 9 1.6-4.5h3" stroke="#f4f3ee" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </svg>
            <div>
              <div className="brand-name">Voice Guard</div>
            </div>
          </div>
          <div className="brand-sub">YUBI · AGENT SAFETY AUDITOR</div>
        </div>
        <nav className="nav" aria-label="Sections">
          {NAV.map((s) => (
            <div key={s.sec} style={{ display: "contents" }}>
              <div className="nav-sec">{s.sec}</div>
              {s.items.map((it) => (
                <button key={it.id} aria-current={route === it.id ? "page" : undefined} onClick={() => (window.location.hash = `/${it.id}`)}>
                  <span className="nav-k">{ALL.indexOf(it) + 1}</span>
                  <span>{it.label}</span>
                  {it.id === "agents" && open > 0 ? <span className="nav-badge">{open}</span> : <span />}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div>
            <div className="k">Stream</div>
            <div className={`conn ${conn}`} style={{ marginTop: 5 }}>
              <i />
              <span className="v">{conn === "live" ? "live" : conn === "polling" ? "polling" : "offline"}</span>
            </div>
          </div>
          <div>
            <div className="k">Policy</div>
            <div className="v trunc" style={{ marginTop: 5 }} title={m?.policy}>{m?.policy ?? "—"}</div>
          </div>
          <div>
            <div className="k">Ledger head</div>
            <div className="v" style={{ marginTop: 5 }} title={m?.ledger_head}>{short(m?.ledger_head, 16)}</div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="top">
          <h1>{cur.title}</h1>
          <span className="crumb">{cur.crumb}</span>
          <span className="grow" />
          {data?.traffic.running && (
            <span className="small ink2 row" style={{ gap: 6 }}>
              <span className="conn live"><i /></span>
              Generating {data.traffic.rate_cps} calls/s
            </span>
          )}
          {data && !data.ledger_summary.ok && <span className="tag HALT">LEDGER BROKEN</span>}
        </header>
        <div className="page">
          {route === "overview" && <Overview data={data} openCall={openCall} />}
          {route === "live" && <LiveCall openCall={openCall} />}
          {route === "calls" && <Calls openCall={openCall} />}
          {route === "inspect" && <Inspector />}
          {route === "agents" && <Agents />}
          {route === "ledger" && <Ledger openCall={openCall} />}
          {route === "policy" && <Policy />}
          {route === "benchmark" && <Benchmark />}
        </div>
      </main>

      {callId && <CallDrawer callId={callId} onClose={closeCall} />}
      {t && <div className={`toast ${t.err ? "err" : ""}`}>{t.text}</div>}
    </div>
  );
}
