import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useOverviewStream } from "./api/client";
import { CallDrawer } from "./components/call/CallDrawer";
import { Sidebar } from "./components/shell/Sidebar";
import { PageHeader, ToastViewport } from "./components/ui";
import { fmtClock, fmtInt } from "./lib/format";
import { isTypingTarget } from "./lib/hooks";
import { go, readRoute, ROUTES, type Route } from "./lib/routes";
import { Landing } from "./landing/Landing";
import { prefersReducedMotion } from "./landing/motion";
import { Agents } from "./pages/Agents";
import { Benchmark } from "./pages/Benchmark";
import { Calls } from "./pages/Calls";
import { Inspector } from "./pages/Inspector";
import { Ledger } from "./pages/Ledger";
import { LiveCall } from "./pages/LiveCall";
import { Overview } from "./pages/Overview";
import { Policy } from "./pages/Policy";

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [callId, setCallId] = useState<string | null>(null);
  const { data, conn, updatedAt } = useOverviewStream();
  const stale = conn === "offline";

  const routeRef = useRef(route);

  // Hash routing; changing page always closes the call drawer. A real page
  // change cross-fades through the View Transitions API where the browser has
  // it and the user has not asked for reduced motion; otherwise it is instant.
  useEffect(() => {
    const on = () => {
      const next = readRoute();
      const changed = next !== routeRef.current;
      routeRef.current = next;
      const apply = () => {
        setRoute(next);
        setCallId(null);
        if (changed) window.scrollTo(0, 0);
      };
      if (changed && "startViewTransition" in document && !prefersReducedMotion()) {
        document.startViewTransition(() => flushSync(apply));
      } else {
        apply();
      }
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  // Keys 1–8 switch pages, ignored while typing or with modifiers.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= ROUTES.length) go(ROUTES[n - 1].id);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  useEffect(() => {
    const cur = ROUTES.find((r) => r.id === route);
    document.title = cur ? `${cur.title} · Yubi Voice Guard` : "Yubi Voice Guard · audits every call your voice agents make";
    document.documentElement.dataset.view = route === "home" ? "landing" : "console";
  }, [route]);

  const openCall = useCallback((id: string) => setCallId(id), []);
  const closeCall = useCallback(() => setCallId(null), []);
  const cur = ROUTES.find((r) => r.id === route) ?? ROUTES[0];

  const meta = (
    <>
      {stale && (
        <span className="pill error" role="status">
          offline{updatedAt ? ` · frozen at ${fmtClock(updatedAt)}` : ""}
        </span>
      )}
      {!stale && data?.traffic.running && (
        <span className="pill">
          <span className="live-dot" aria-hidden="true" />
          generating {fmtInt(data.traffic.rate_cps)} calls/s
        </span>
      )}
      {!stale && data && !data.ledger_summary.ok && <span className="pill halt">■ ledger chain broken at #{data.ledger_summary.first_bad_seq}</span>}
    </>
  );

  if (route === "home") {
    return (
      <>
        <Landing data={data} conn={conn} openCall={openCall} />
        {callId && <CallDrawer callId={callId} onClose={closeCall} />}
        <ToastViewport />
      </>
    );
  }

  return (
    <div className="app">
      <a className="sr-only" href="#main">
        Skip to content
      </a>
      <Sidebar route={route} data={data} conn={conn} updatedAt={updatedAt} />
      <main className="main" id="main">
        <div key={route} className={`page ${stale ? "is-stale" : ""}`}>
          <PageHeader title={cur.title} description={cur.description} actions={meta} />
          {route === "overview" && <Overview data={data} stale={stale} updatedAt={updatedAt} openCall={openCall} />}
          {route === "calls" && <Calls openCall={openCall} />}
          {route === "agents" && <Agents />}
          {route === "live" && <LiveCall openCall={openCall} />}
          {route === "inspect" && <Inspector />}
          {route === "ledger" && <Ledger openCall={openCall} />}
          {route === "policy" && <Policy />}
          {route === "benchmark" && <Benchmark />}
        </div>
      </main>
      {callId && <CallDrawer callId={callId} onClose={closeCall} />}
      <ToastViewport />
    </div>
  );
}
