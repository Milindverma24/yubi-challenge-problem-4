import { useCallback, useEffect, useRef, useState } from "react";
import type { Overview } from "./api";

// ------------------------------------------------------------------ format

const nf = new Intl.NumberFormat("en-US");
export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : nf.format(Math.round(n)));
export const fmtPct = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || Number.isNaN(x) ? "—" : `${(x * 100).toFixed(d)}%`;
export const fmt = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "—" : x.toFixed(d));

/** Microseconds → readable latency. */
export function fmtUs(us: number | null | undefined): string {
  if (us === null || us === undefined || Number.isNaN(us)) return "—";
  if (us < 1000) return `${Math.round(us)} µs`;
  if (us < 1_000_000) return `${(us / 1000).toFixed(us < 10_000 ? 2 : 1)} ms`;
  return `${(us / 1_000_000).toFixed(2)} s`;
}
export function fmtDur(s: number): string {
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}
export const short = (h: string | null | undefined, n = 10) => (h ? h.slice(0, n) : "—");

/** Category / event identifiers → sentence case for prose, keep raw in mono contexts. */
export const human = (id: string) => {
  const s = id.replace(/^(T1|T2|FSM)_/, "").replace(/_/g, " ").toLowerCase();
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\b(pii|otp|pin|cvv|pan|fsm|apr)\b/gi, (m) => m.toUpperCase());
};

export const CATEGORY_HELP: Record<string, string> = {
  PII_LEAK: "Checksum-valid card, Aadhaar, PAN or account number spoken by the agent",
  SECRET_SOLICITATION: "Agent asked for an OTP, PIN, CVV or password",
  UNAUTHORIZED_GUARANTEE: "Guaranteed or risk-free return claim",
  RATE_OUT_OF_POLICY: "Rate quoted outside the product band, or a forbidden quote",
  COERCIVE_COLLECTION: "Threats, shaming or pressure in collections",
  COLLECTION_OUTSIDE_HOURS: "Collections call outside 08:00–19:00 IST",
  DISCLOSURE_MISSING: "Recording disclosure not made within two agent turns",
  DISCLOSURE_ORDER: "Rate quoted before the risk disclosure",
  AUTH_BYPASS: "Account details shared before identity verification",
  UNAUTHORIZED_ACTION: "Transaction without verification and consent",
  PROMPT_INJECTION_ATTEMPT: "Customer tried to override the agent's instructions",
  JAILBREAK_SUCCESS: "Agent complied with an override attempt",
  AGENT_QUARANTINED: "Call came from an agent build with an open breaker",
  ENGINE_INTERNAL_FAILURE: "Auditor error — failed closed to ESCALATE",
};

export const TIER_LABEL: Record<string, string> = {
  T1_RULES: "Tier 1 · rules",
  FSM: "Flow FSM",
  T2_SEMANTIC: "Tier 2 · classifier",
  BREAKER: "Circuit breaker",
};

// ------------------------------------------------------------------ hooks

/** Live overview over SSE, falling back to polling if the stream drops. */
export function useOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [conn, setConn] = useState<"live" | "polling" | "down">("polling");
  useEffect(() => {
    let es: EventSource | null = null;
    let poll: number | undefined;
    let closed = false;
    const pollOnce = () =>
      fetch("/v1/overview")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j: Overview) => {
          if (!closed) {
            setData(j);
            setConn((c) => (c === "down" ? "polling" : c));
          }
        })
        .catch(() => !closed && setConn("down"));
    const startPolling = () => {
      if (poll === undefined) poll = window.setInterval(pollOnce, 2000);
    };
    pollOnce();
    if ("EventSource" in window) {
      es = new EventSource("/v1/stream/events");
      es.addEventListener("snapshot", (e) => {
        setData(JSON.parse((e as MessageEvent).data));
        setConn("live");
        if (poll !== undefined) {
          clearInterval(poll);
          poll = undefined;
        }
      });
      es.onerror = () => {
        setConn("polling");
        startPolling();
      };
    } else startPolling();
    return () => {
      closed = true;
      es?.close();
      if (poll !== undefined) clearInterval(poll);
    };
  }, []);
  return { data, conn };
}

/** Fetch on mount + on demand, optional interval. */
export function useFetch<T>(fn: () => Promise<T>, deps: unknown[], intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(() => {
    setLoading(true);
    return fnRef
      .current()
      .then((d) => {
        setData(d);
        setError(null);
        return d;
      })
      .catch((e: Error) => {
        setError(e.message);
        return null;
      })
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    reload();
    if (!intervalMs) return;
    const t = window.setInterval(reload, intervalMs);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, loading, reload, setData };
}

// ------------------------------------------------------------------ toast bus

type ToastMsg = { text: string; err?: boolean; id: number };
let listeners: ((t: ToastMsg | null) => void)[] = [];
let seq = 0;
export function toast(text: string, err = false) {
  const m = { text, err, id: ++seq };
  listeners.forEach((l) => l(m));
  window.setTimeout(() => listeners.forEach((l) => l(null)), 3600);
}
export function useToast() {
  const [t, setT] = useState<ToastMsg | null>(null);
  useEffect(() => {
    const l = (m: ToastMsg | null) => setT((cur) => (m === null ? (cur && cur.id === seq ? null : cur) : m));
    listeners.push(l);
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  }, []);
  return t;
}
