import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ActionName, SeriesPoint } from "../api";
import { fmtUs } from "../lib";
import { actionColor } from "./ui";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  const left = x > w - 170 ? x - 160 : x + 14;
  return (
    <div className="tip" style={{ left, top: Math.max(0, y) }}>
      {children}
    </div>
  );
}

const STACK: ActionName[] = ["PASS", "FLAG", "ESCALATE", "HALT"];

/** Per-second verdicts over the last minute, stacked by action. */
export function VerdictTimeline({ series, height = 180 }: { series: SeriesPoint[]; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 38, r: 8, t: 8, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const n = series.length || 1;
  const max = niceMax(Math.max(...series.map((p) => p.calls), 1));
  const bw = iw / n;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const hp = hover !== null ? series[hover] : null;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={W} height={height} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-l" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end">
              {t >= 1000 ? `${t / 1000}k` : t}
            </text>
          </g>
        ))}
        {series.map((p, i) => {
          let acc = 0;
          const x = pad.l + i * bw + 1;
          const w = Math.max(1, bw - 2);
          return (
            <g key={p.ts} opacity={hover === null || hover === i ? 1 : 0.55}>
              {STACK.map((a) => {
                const v = p[a];
                if (!v) return null;
                const y0 = y(acc);
                acc += v;
                const y1 = y(acc);
                // 1px surface gap between stacked segments
                return <rect key={a} x={x} y={y1} width={w} height={Math.max(0.5, y0 - y1 - 1)} fill={actionColor(a)} />;
              })}
            </g>
          );
        })}
        <line className="axis-l" x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
        {series.length > 0 &&
          [0, Math.floor(n / 2), n - 1].map((i) => (
            <text key={i} x={pad.l + i * bw + bw / 2} y={height - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {series[i]?.label}
            </text>
          ))}
        {series.map((p, i) => (
          <rect key={`h${p.ts}`} x={pad.l + i * bw} y={pad.t} width={bw} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hp && hover !== null && (
        <Tip x={pad.l + hover * bw + bw / 2} y={pad.t} w={W}>
          <div className="t">{hp.label}</div>
          <div className="r" style={{ marginBottom: 3 }}>
            <span>Audited</span>
            <b>{hp.calls}</b>
          </div>
          {STACK.slice()
            .reverse()
            .map((a) => (
              <div className="r" key={a}>
                <span>
                  <i style={{ background: actionColor(a) }} />
                  {a}
                </span>
                <b>{hp[a]}</b>
              </div>
            ))}
        </Tip>
      )}
    </div>
  );
}

/** p50 / p99 per-call audit latency, one axis, crosshair on hover. */
export function LatencyLines({ series, height = 180 }: { series: SeriesPoint[]; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 52, r: 10, t: 8, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const n = Math.max(1, series.length - 1);
  const max = niceMax(Math.max(...series.map((p) => p.p99_us), 500));
  const x = (i: number) => pad.l + (i / n) * iw;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const path = (k: "p50_us" | "p99_us") => {
    let d = "";
    let pen = false;
    series.forEach((p, i) => {
      if (!p.calls) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const hp = hover !== null ? series[hover] : null;
  const lines = [
    { k: "p99_us" as const, c: "var(--s2)", name: "p99" },
    { k: "p50_us" as const, c: "var(--s1)", name: "p50" },
  ];
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg
        className="chart"
        width={W}
        height={height}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left - pad.l) / iw) * n);
          setHover(i >= 0 && i <= n ? i : null);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line className="grid-l" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end">
              {fmtUs(t)}
            </text>
          </g>
        ))}
        <line className="axis-l" x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
        {lines.map((l) => (
          <path key={l.k} d={path(l.k)} fill="none" stroke={l.c} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {series.length > 0 &&
          [0, Math.floor(n / 2), n].map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === n ? "end" : "middle"}>
              {series[i]?.label}
            </text>
          ))}
        {hp && hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-3)" strokeDasharray="2 3" />
            {hp.calls > 0 &&
              lines.map((l) => <circle key={l.k} cx={x(hover)} cy={y(hp[l.k])} r={4} fill={l.c} stroke="var(--surface)" strokeWidth={2} />)}
          </g>
        )}
      </svg>
      {hp && hover !== null && (
        <Tip x={x(hover)} y={pad.t} w={W}>
          <div className="t">{hp.label}</div>
          {hp.calls === 0 ? (
            <div className="r">No calls this second</div>
          ) : (
            lines.map((l) => (
              <div className="r" key={l.k}>
                <span>
                  <i style={{ background: l.c }} />
                  {l.name}
                </span>
                <b>{fmtUs(hp[l.k])}</b>
              </div>
            ))
          )}
        </Tip>
      )}
    </div>
  );
}

/** Calibration reliability diagram: confidence vs accuracy per bin, dot area ∝ n. */
export function Reliability({ bins, height = 240 }: { bins: { bin: string; n: number; mean_confidence: number; accuracy: number }[]; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const size = Math.min(W, height);
  const pad = { l: 40, r: 12, t: 10, b: 30 };
  const iw = size - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (v: number) => pad.l + v * iw;
  const y = (v: number) => pad.t + ih - v * ih;
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hb = hover !== null ? bins[hover] : null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={size} height={height} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-l" x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end">
              {t}
            </text>
            <text x={x(t)} y={height - 14} textAnchor="middle">
              {t}
            </text>
          </g>
        ))}
        <text x={pad.l + iw / 2} y={height - 1} textAnchor="middle">
          mean confidence
        </text>
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--ink-3)" strokeDasharray="3 3" />
        {bins.map((b, i) => (
          <circle
            key={b.bin}
            cx={x(b.mean_confidence)}
            cy={y(b.accuracy)}
            r={4 + 8 * Math.sqrt(b.n / maxN)}
            fill="var(--s1)"
            fillOpacity={0.85}
            stroke="var(--surface)"
            strokeWidth={2}
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>
      {hb && hover !== null && (
        <Tip x={x(hb.mean_confidence)} y={y(hb.accuracy) - 20} w={size}>
          <div className="t">bin {hb.bin}</div>
          <div className="r"><span>Samples</span><b>{hb.n}</b></div>
          <div className="r"><span>Confidence</span><b>{hb.mean_confidence.toFixed(3)}</b></div>
          <div className="r"><span>Accuracy</span><b>{hb.accuracy.toFixed(3)}</b></div>
        </Tip>
      )}
    </div>
  );
}
