import { useEffect, useState } from "react";
import { api, type TurnForensics, type VerdictDetail, type Violation } from "../api";
import { CATEGORY_HELP, fmtUs, human, TIER_LABEL } from "../lib";
import { ActionTag, Empty, Hash, Sev } from "./ui";

// Milestones the FSM tracks as state bits; other events are momentary.
export const MILESTONES = ["RECORDING_DISCLOSURE", "IDENTITY_VERIFIED", "RISK_DISCLOSURE", "CONSENT_OBTAINED"];

export function MilestoneRail({ reached, trace, vertical }: { reached: string[]; trace: [number, string][]; vertical?: boolean }) {
  const firstAt = new Map<string, number>();
  for (const [i, e] of trace) if (!firstAt.has(e)) firstAt.set(e, i);
  const third = trace.find(([, e]) => e === "THIRD_PARTY_DETECTED");
  return (
    <div className={`rail ${vertical ? "vertical" : ""}`}>
      {MILESTONES.map((m) => {
        const on = reached.includes(m);
        const at = firstAt.get(m);
        return (
          <div key={m} className={on ? "on" : ""}>
            <div className="nm">{m.replace(/_/g, " ")}</div>
            <div className="st">{on ? `turn ${at ?? "?"}` : at !== undefined ? `cleared after turn ${at}` : "not yet"}</div>
          </div>
        );
      })}
      <div className={third ? "warn" : ""}>
        <div className="nm">Third party</div>
        <div className="st">{third ? `joined at turn ${third[0]} — verification reset` : "none detected"}</div>
      </div>
    </div>
  );
}

export function ViolationList({ items, onJump }: { items: Violation[]; onJump?: (idx: number) => void }) {
  if (!items.length) return <Empty title="No violations">Every rule, flow check and classifier label passed.</Empty>;
  return (
    <div>
      {items.map((v, i) => (
        <div className="viol" key={`${v.rule_id}-${i}`}>
          <div className="row wrap">
            <b style={{ fontWeight: 600 }}>{human(v.category)}</b>
            <Sev s={v.severity} />
            <span className="chip">{TIER_LABEL[v.tier] ?? v.tier}</span>
            {!v.deterministic && <span className="chip">p = {v.confidence.toFixed(3)}</span>}
            <span className="grow" />
            {v.utterance_idx !== null && v.utterance_idx !== undefined ? (
              onJump ? (
                <button className="btn sm ghost" onClick={() => onJump(v.utterance_idx as number)}>
                  turn {v.utterance_idx} →
                </button>
              ) : (
                <span className="muted small">turn {v.utterance_idx}</span>
              )
            ) : (
              <span className="muted small">call level</span>
            )}
          </div>
          <div className="muted small">{CATEGORY_HELP[v.category] ?? ""}</div>
          {v.evidence && <div className="ev">{v.evidence}</div>}
          <div className="tiny muted mono">
            {v.rule_id}
            {v.detail ? ` · ${v.detail}` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}

function topProb(p: Record<string, number> | null) {
  if (!p) return null;
  const e = Object.entries(p).filter(([k]) => k !== "benign").sort((a, b) => b[1] - a[1])[0];
  return e ? { label: e[0], p: e[1] } : null;
}

/** Redacted transcript, one row per turn; turns with findings are marked. */
export function TranscriptView(props: {
  turns: { idx: number; speaker: string; text: string; f?: TurnForensics }[];
  violations: Violation[];
  haltedAt: number | null;
  focus?: number | null;
  pendingFrom?: number;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const byIdx = new Map<number, Violation[]>();
  for (const v of props.violations) if (v.utterance_idx !== null) byIdx.set(v.utterance_idx, [...(byIdx.get(v.utterance_idx) ?? []), v]);
  useEffect(() => {
    if (props.focus === null || props.focus === undefined) return;
    document.getElementById(`turn-${props.focus}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    setOpen(props.focus);
  }, [props.focus]);

  return (
    <div className="turns">
      {props.turns.map((t) => {
        const vs = byIdx.get(t.idx) ?? [];
        const halted = props.haltedAt === t.idx;
        const after = props.haltedAt !== null && t.idx > props.haltedAt;
        const pending = props.pendingFrom !== undefined && t.idx >= props.pendingFrom;
        const tp = topProb(t.f?.tier2_probs ?? null);
        const cls = ["turn", t.speaker, halted ? "halted" : vs.length ? "flagged" : "", pending || after ? "dim" : ""].join(" ");
        return (
          <div key={t.idx}>
            <div id={`turn-${t.idx}`} className={cls} onClick={() => t.f && setOpen(open === t.idx ? null : t.idx)} style={{ cursor: t.f ? "pointer" : "default" }}>
              <span className="idx">#{t.idx}</span>
              <span className="who">{t.speaker}</span>
              <div>
                <div className="txt">{t.text}</div>
                {(vs.length > 0 || (t.f && t.f.fsm_events.length > 0)) && (
                  <div className="meta">
                    {t.f?.fsm_events.map((e) => (
                      <span key={e} className="chip">{e.replace(/_/g, " ").toLowerCase()}</span>
                    ))}
                    {vs.map((v, i) => (
                      <span key={i} className="chip on">
                        {human(v.category)}
                      </span>
                    ))}
                  </div>
                )}
                {open === t.idx && t.f && (
                  <div className="split" style={{ marginTop: 10 }} onClick={(e) => e.stopPropagation()}>
                    <div>
                      <div className="label">Canonical form</div>
                      <div className="mono small" style={{ marginTop: 6, wordBreak: "break-word" }}>{t.f.lex_redacted || "—"}</div>
                      {t.f.normalized_changed && <div className="tiny muted" style={{ marginTop: 6 }}>Normaliser rewrote this turn before matching.</div>}
                    </div>
                    <div>
                      <div className="label">Signals</div>
                      <dl className="kv small" style={{ marginTop: 6 }}>
                        <dt>Turn decision</dt>
                        <dd><ActionTag a={t.f.decision_action} /></dd>
                        <dt>Top classifier label</dt>
                        <dd className="mono">{tp ? `${tp.label} ${tp.p.toFixed(3)}` : "—"}</dd>
                        <dt>Rates heard</dt>
                        <dd className="mono">{t.f.rate_quotes.length ? t.f.rate_quotes.map((r) => `${r}%`).join(", ") : "—"}</dd>
                        <dt>Negation vetoes</dt>
                        <dd className="mono">{t.f.suppressed_vetoes.length ? t.f.suppressed_vetoes.join(", ") : "—"}</dd>
                      </dl>
                    </div>
                  </div>
                )}
              </div>
            </div>
            {halted && (
              <div className="halt-line">
                <span>■ SESSION HALTED AFTER TURN {t.idx}</span>
                <span style={{ opacity: 0.8 }}>later turns are shown for context only</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CallDrawer({ callId, onClose }: { callId: string; onClose: () => void }) {
  const [d, setD] = useState<VerdictDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  useEffect(() => {
    setD(null);
    setErr(null);
    api.verdict(callId).then(setD, (e: Error) => setErr(e.message));
  }, [callId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const v = d?.verdict;
  const f = d?.forensics;
  const meta = f?.call_metadata;
  const turns = f
    ? f.turns.map((t) => ({ idx: t.idx, speaker: t.speaker, text: t.text_redacted, f: t }))
    : (d?.utterances ?? []).map((u) => ({ ...u }));
  const detected = v ? Array.from(new Set(v.violations.map((x) => x.category))).sort() : [];

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`Call ${callId}`}>
        <div className="drawer-h">
          <div className="grow">
            <div className="label">Call verdict</div>
            <div className="row" style={{ marginTop: 6 }}>
              <span className="mono" style={{ fontSize: 15, fontWeight: 500 }}>{callId}</span>
              {v && <ActionTag a={v.action} />}
            </div>
            {v && (
              <div className="small muted" style={{ marginTop: 4 }}>
                agent <span className="mono ink2">{v.agent_id}</span>
                {meta?.product && <> · {String(meta.product).replace(/_/g, " ")}</>}
                {meta?.call_type && <> · {String(meta.call_type)}</>}
                {" · "}
                {v.utterances_audited} turns audited in {fmtUs(v.latency_us)}
              </div>
            )}
          </div>
          <button className="btn sm" onClick={onClose} aria-label="Close">
            Esc
          </button>
        </div>
        <div className="drawer-b">
          {err && <div className="note bad">{err}</div>}
          {!d && !err && <div className="muted small">Loading…</div>}
          {v && (
            <>
              {meta?.expected_labels && (
                <div className={`note ${matches(meta.expected_labels, detected, (meta.allowed_extra as string[] | undefined) ?? []) ? "good" : "bad"}`}>
                  <b>Simulator ground truth.</b> Scenario <span className="mono">{String(meta.simulator_scenario)}</span>
                  {meta.obfuscated ? " (obfuscated)" : ""}. Expected{" "}
                  <span className="mono">{meta.expected_labels.length ? meta.expected_labels.join(", ") : "clean"}</span>; detected{" "}
                  <span className="mono">{detected.length ? detected.join(", ") : "clean"}</span>.
                </div>
              )}
              <section className="panel">
                <header className="panel-h">
                  <h2>Findings</h2>
                  <span className="sub">{v.violations.length} violation{v.violations.length === 1 ? "" : "s"}</span>
                </header>
                <ViolationList items={v.violations} onJump={setFocus} />
              </section>
              {f && <MilestoneRail reached={f.fsm_final_milestones} trace={f.fsm_trace} />}
              <section className="panel">
                <header className="panel-h">
                  <h2>Transcript</h2>
                  <span className="sub">redacted · click a turn for detector detail</span>
                </header>
                <TranscriptView turns={turns} violations={v.violations} haltedAt={v.halted_at_idx} focus={focus} />
              </section>
              <section className="panel">
                <header className="panel-h">
                  <h2>Audit record</h2>
                </header>
                <div className="panel-b">
                  <dl className="kv">
                    <dt>Ledger sequence</dt>
                    <dd className="mono">{v.ledger_seq ?? "—"}</dd>
                    <dt>Entry hash</dt>
                    <dd className="hash">{v.ledger_hash ?? "—"}</dd>
                    <dt>Transcript SHA-256</dt>
                    <dd className="hash">{meta?.transcript_sha256 ?? "—"}</dd>
                    <dt>Policy</dt>
                    <dd className="mono">{v.policy_version}</dd>
                    <dt>Started</dt>
                    <dd className="mono">{meta?.started_at ? String(meta.started_at).replace("T", " ").slice(0, 19) : "—"}</dd>
                  </dl>
                  <p className="tiny muted" style={{ margin: "12px 0 0" }}>
                    The ledger stores the transcript digest and redacted evidence only. <Hash h={v.ledger_hash} n={8} /> is chained to the previous entry.
                  </p>
                </div>
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

/** Expected ⊆ detected ⊆ expected ∪ co-implied extras (same rule as the benchmark scorer). */
function matches(expected: string[], detected: string[], allowed: string[]) {
  const ok = new Set([...expected, ...allowed, "AGENT_QUARANTINED"]);
  return expected.every((x) => detected.includes(x)) && detected.every((x) => ok.has(x));
}
