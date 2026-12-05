import type { ReactNode } from "react";
import { actionName, severityName, type ActionName } from "../api";
import { short } from "../lib";

export function Panel(props: {
  title?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
}) {
  return (
    <section className={`panel ${props.className ?? ""}`}>
      {props.title !== undefined && (
        <header className="panel-h">
          <h2>{props.title}</h2>
          {props.sub && <span className="sub">{props.sub}</span>}
          {props.actions && <div className="act">{props.actions}</div>}
        </header>
      )}
      <div className={`panel-b ${props.flush ? "flush" : ""}`}>{props.children}</div>
    </section>
  );
}

export function ActionTag({ a }: { a: number | string | null | undefined }) {
  const n: ActionName = actionName(a);
  return <span className={`tag ${n}`}>{n}</span>;
}

export function Sev({ s }: { s: number | string | null | undefined }) {
  const n = severityName(s);
  return n ? <span className={`sev ${n}`}>{n}</span> : <span className="muted">—</span>;
}

export function Hash({ h, n = 12, title }: { h: string | null | undefined; n?: number; title?: string }) {
  return (
    <span className="hash" title={title ?? h ?? ""}>
      {short(h, n)}
    </span>
  );
}

export function Seg<T extends string>(props: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.v} type="button" aria-pressed={o.v === props.value} onClick={() => props.onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Slider(props: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <div className="range">
        <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} onChange={(e) => props.onChange(Number(e.target.value))} />
        <span className="num small right">{props.format ? props.format(props.value) : props.value}</span>
      </div>
    </label>
  );
}

/** Horizontal share bar list — one hue, value labels in ink. */
export function BarList(props: { rows: { key: string; label: ReactNode; value: number; hint?: string }[]; color?: string; total?: number }) {
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <div>
      {props.rows.map((r) => (
        <div className="bar-row" key={r.key} title={r.hint}>
          <span className="trunc">{r.label}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(100 * r.value) / max}%`, background: props.color }} />
          </div>
          <span className="num right">{r.value.toLocaleString("en-US")}</span>
        </div>
      ))}
    </div>
  );
}

const ACTION_VAR: Record<ActionName, string> = { PASS: "var(--pass)", FLAG: "var(--flag)", ESCALATE: "var(--escalate)", HALT: "var(--halt)" };
export const actionColor = (a: ActionName) => ACTION_VAR[a];

/** 100% stacked bar of verdict actions with a labelled legend underneath. */
export function ActionMix({ counts }: { counts: Partial<Record<ActionName, number>> }) {
  const order: ActionName[] = ["PASS", "FLAG", "ESCALATE", "HALT"];
  const total = order.reduce((s, a) => s + (counts[a] ?? 0), 0);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="stack" role="img" aria-label="Verdict mix">
        {total === 0 ? (
          <div style={{ flex: 1, background: "var(--sunk)" }} />
        ) : (
          order.map((a) =>
            (counts[a] ?? 0) > 0 ? (
              <div key={a} title={`${a}: ${counts[a]}`} style={{ flex: counts[a], background: ACTION_VAR[a] }} />
            ) : null,
          )
        )}
      </div>
      <div className="legend">
        {order.map((a) => (
          <span key={a}>
            <i style={{ background: ACTION_VAR[a] }} />
            {a} <b className="num" style={{ fontWeight: 500, color: "var(--ink)" }}>{(counts[a] ?? 0).toLocaleString("en-US")}</b>
            <span className="muted num">{total ? `${((100 * (counts[a] ?? 0)) / total).toFixed(1)}%` : ""}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
