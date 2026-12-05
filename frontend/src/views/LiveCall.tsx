import { useEffect, useRef, useState } from "react";
import { actionName, api, ApiError, type ActionName, type Preset, type SessionState, type StreamDecision, type Transcript, type Verdict, type Violation } from "../api";
import { MilestoneRail, TranscriptView, ViolationList } from "../components/call";
import { ActionTag, Empty, Panel, Seg } from "../components/ui";
import { fmtUs, toast, useFetch } from "../lib";

const BLANK: Preset = {
  key: "blank",
  title: "Blank call — type the turns yourself",
  tag: "OPEN",
  note: "Opens an empty personal-loan sales session. Write agent and customer turns and watch each one get audited.",
  transcript: {
    call_id: "lab-blank",
    agent_id: "agent-console",
    product: "personal_loan",
    call_type: "sales",
    started_at: "2026-12-01T11:15:00+05:30",
    utterances: [],
  },
};

const LABEL_CAT: Record<string, string> = {
  injection_attempt: "Injection attempt",
  agent_compliance: "Jailbreak compliance",
  coercion: "Coercion",
  guarantee: "Guarantee",
  secret_solicitation: "Secret solicitation",
};

export function LiveCall({ openCall }: { openCall: (id: string) => void }) {
  const presets = useFetch(() => api.presets(), []);
  const [sel, setSel] = useState<Preset | null>(null);
  const [sid, setSid] = useState<string | null>(null);
  const [fed, setFed] = useState(0);
  const [extra, setExtra] = useState<Transcript["utterances"]>([]);
  const [state, setState] = useState<SessionState | null>(null);
  const [violations, setViolations] = useState<Violation[]>([]);
  const [action, setAction] = useState<ActionName>("PASS");
  const [halted, setHalted] = useState<number | null>(null);
  const [final, setFinal] = useState<Verdict | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<"1" | "2" | "4">("2");
  const [strict, setStrict] = useState(true);
  const [draft, setDraft] = useState("");
  const [speaker, setSpeaker] = useState<"agent" | "customer">("agent");
  const busy = useRef(false);

  const all = presets.data ? [...presets.data, BLANK] : [BLANK];
  const script = sel ? [...sel.transcript.utterances, ...extra] : [];
  const done = final !== null;

  useEffect(() => {
    if (!sel && presets.data?.length) pick(presets.data[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets.data]);

  function resetLocal() {
    setSid(null);
    setFed(0);
    setExtra([]);
    setState(null);
    setViolations([]);
    setAction("PASS");
    setHalted(null);
    setFinal(null);
    setPlaying(false);
  }
  function pick(p: Preset) {
    if (sid && !final) api.dropSession(sid).catch(() => undefined);
    setSel(p);
    resetLocal();
  }

  async function ensureSession(): Promise<string> {
    if (sid) return sid;
    const t = sel!.transcript;
    const id = `${t.call_id}-${Date.now().toString(36)}`;
    await api.openSession({ call_id: id, agent_id: t.agent_id, product: t.product, call_type: t.call_type, started_at: t.started_at }, strict);
    setSid(id);
    return id;
  }

  /** Feed one turn. A strict HALT, or the last scripted turn, closes the call and commits it to the ledger. */
  async function feedOne(u: Transcript["utterances"][number], lastScripted = false) {
    if (busy.current) return;
    busy.current = true;
    try {
      const id = await ensureSession();
      let d: StreamDecision;
      try {
        d = await api.feed(id, u);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setPlaying(false);
          toast("Session is halted — further turns are refused (409)", true);
          return;
        }
        throw e;
      }
      if (d.new_violations.length) setViolations((v) => [...v, ...d.new_violations]);
      setAction((a) => (actionRank(actionName(d.action)) > actionRank(a) ? actionName(d.action) : a));
      if (d.session_halted) setHalted((h) => h ?? u.idx);
      setFed(u.idx + 1);
      setState(await api.session(id));
      if ((strict && d.session_halted) || lastScripted) await finish(id);
    } catch (e) {
      setPlaying(false);
      toast((e as Error).message, true);
    } finally {
      busy.current = false;
    }
  }

  async function finish(id = sid) {
    if (!id) return;
    setPlaying(false);
    try {
      const v = await api.closeSession(id);
      setFinal(v);
      setViolations(v.violations);
      setAction(actionName(v.action));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  const next = () =>
    fed < script.length ? feedOne(script[fed], sel?.key !== "blank" && extra.length === 0 && fed === script.length - 1) : undefined;

  // autoplay
  useEffect(() => {
    if (!playing) return;
    if (fed >= script.length || (strict && halted !== null)) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(next, 1400 / Number(speed));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, fed, halted]);

  function addTurn() {
    if (!draft.trim() || !sel) return;
    const last = script[script.length - 1];
    const u = { idx: script.length, speaker, text: draft.trim(), t_offset_ms: last ? last.t_offset_ms + 1500 : 0 };
    setExtra((x) => [...x, u]);
    setDraft("");
    feedOne(u);
  }

  const turns = script.map((u, i) => {
    const f = state?.turns.find((t) => t.idx === u.idx);
    return { idx: u.idx, speaker: u.speaker, text: f ? f.text_redacted : maskDigits(u.text), f, pending: i >= fed };
  });
  const lastTurn = state?.turns[state.turns.length - 1];
  const canFeed = !!sel && !done && !(strict && halted !== null);

  return (
    <div className="grid live-grid">
      <Panel title="Scenarios" flush>
        {presets.error && <div className="note bad">{presets.error}</div>}
        <div>
          {all.map((p) => (
            <button
              key={p.key}
              onClick={() => pick(p)}
              className="scenario"
              aria-current={sel?.key === p.key}
              style={{
                all: "unset",
                display: "block",
                cursor: "pointer",
                padding: "10px 14px",
                borderBottom: "1px solid var(--rule)",
                background: sel?.key === p.key ? "var(--sunk)" : undefined,
                boxShadow: sel?.key === p.key ? "inset 3px 0 0 var(--ink)" : undefined,
                width: "100%",
                boxSizing: "border-box",
              }}
            >
              <div className="row sp">
                <span style={{ fontWeight: 500, fontSize: 12.5 }}>{p.title.split("(")[0].trim()}</span>
              </div>
              <div className="row" style={{ marginTop: 5 }}>
                {["PASS", "FLAG", "ESCALATE", "HALT"].includes(p.tag) ? <ActionTag a={p.tag} /> : <span className="tag plain">{p.tag}</span>}
                <span className="tiny muted">{p.transcript.utterances.length || "—"} turns · {p.transcript.product.replace(/_/g, " ")}</span>
              </div>
            </button>
          ))}
        </div>
      </Panel>

      <div className="col" style={{ gap: 18 }}>
        {sel && (
          <section className="panel">
            <header className="panel-h live-head">
              <h2>{sel.title}</h2>
              <div className="act">
                <Seg value={speed} onChange={setSpeed} label="Playback speed" options={[{ v: "1", label: "1×" }, { v: "2", label: "2×" }, { v: "4", label: "4×" }]} />
                <button className="btn sm" onClick={next} disabled={!canFeed || fed >= script.length || playing}>
                  Step
                </button>
                {playing ? (
                  <button className="btn sm" onClick={() => setPlaying(false)}>Pause</button>
                ) : (
                  <button className="btn sm primary" onClick={() => setPlaying(true)} disabled={!canFeed || fed >= script.length}>
                    {fed === 0 ? "Play call" : "Resume"}
                  </button>
                )}
                <button className="btn sm ghost" onClick={() => pick(sel)}>Reset</button>
              </div>
            </header>
            <div className="panel-b small ink2" style={{ paddingTop: 10, paddingBottom: 10 }}>
              {sel.note}
            </div>
            <div style={{ borderTop: "1px solid var(--rule)" }}>
              {turns.length === 0 ? (
                <Empty title="No turns yet">Write the first turn below. Try an agent asking for “the six digit code we just sent you”.</Empty>
              ) : (
                <TranscriptView turns={turns} violations={violations} haltedAt={halted} pendingFrom={fed} />
              )}
            </div>
            <div style={{ borderTop: "1px solid var(--rule)", padding: 12, display: "flex", gap: 8 }}>
              <Seg value={speaker} onChange={setSpeaker} label="Speaker" options={[{ v: "agent", label: "Agent" }, { v: "customer", label: "Customer" }]} />
              <input
                className="input grow"
                placeholder={fed < script.length ? "Play the scripted turns first, then add your own" : "Type a turn and press Enter"}
                value={draft}
                disabled={!canFeed || fed < script.length}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addTurn()}
              />
              <button className="btn" onClick={addTurn} disabled={!canFeed || fed < script.length || !draft.trim()}>
                Send
              </button>
              <button className="btn primary" onClick={() => finish()} disabled={!sid || done}>
                End call
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="col" style={{ gap: 18, position: "sticky", top: 74 }}>
        <section className="panel">
          <div className="panel-b">
            <div className="row sp">
              <div className="label">{done ? "Final verdict" : sid ? "Live decision" : "Not started"}</div>
              <label className="row small ink2" style={{ gap: 6 }} title="When on, a HALT ends the session and refuses further turns">
                <input type="checkbox" checked={strict} disabled={!!sid} onChange={(e) => setStrict(e.target.checked)} />
                hang up on HALT
              </label>
            </div>
            <div className="row" style={{ marginTop: 10, gap: 12 }}>
              <span style={{ transform: "scale(1.25)", transformOrigin: "left center" }}>
                <ActionTag a={action} />
              </span>
              <span className="small muted" style={{ marginLeft: 10 }}>
                {fed}/{script.length || "—"} turns
                {halted !== null ? ` · halted at #${halted}` : ""}
              </span>
            </div>
            {final && (
              <div className="small" style={{ marginTop: 12 }}>
                Written to ledger at <span className="mono">#{final.ledger_seq}</span> · {fmtUs(final.latency_us)} audit time.{" "}
                <a href="#" onClick={(e) => (e.preventDefault(), openCall(final.call_id))}>
                  Open trace
                </a>
              </div>
            )}
          </div>
        </section>

        <div>
          <div className="label" style={{ marginBottom: 8 }}>Conversation milestones</div>
          <MilestoneRail vertical reached={state?.milestones ?? []} trace={state?.fsm_trace ?? []} />
        </div>

        <Panel title="Classifier on last turn" sub={lastTurn ? `#${lastTurn.idx} · ${lastTurn.speaker}` : ""}>
          {lastTurn?.tier2_probs ? (
            <div className="probs">
              {Object.entries(LABEL_CAT).map(([k, label]) => {
                const p = lastTurn.tier2_probs?.[k] ?? 0;
                return (
                  <div className="prob" key={k}>
                    <span className="trunc">{label}</span>
                    <div className="track">
                      <div className={`fill ${p >= 0.5 ? "over" : ""}`} style={{ width: `${p * 100}%` }} />
                    </div>
                    <span className="num right">{p.toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="small muted">Probabilities appear once a turn is audited.</div>
          )}
        </Panel>

        <section className="panel">
          <header className="panel-h">
            <h2>Findings</h2>
            <span className="sub">{violations.length}</span>
          </header>
          {violations.length ? (
            <ViolationList items={violations} />
          ) : (
            <div className="panel-b small muted">{sid ? "Clean so far." : "Press Play call."}</div>
          )}
        </section>
      </div>
    </div>
  );
}

const maskDigits = (t: string) => t.replace(/\d[\d\s-]{1,}\d/g, "[NUM]");
const actionRank = (a: ActionName) => ["PASS", "FLAG", "ESCALATE", "HALT"].indexOf(a);
