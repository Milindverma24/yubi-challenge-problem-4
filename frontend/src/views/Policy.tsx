import { useEffect, useRef, useState } from "react";
import { api, type PolicyInfo } from "../api";
import { Panel } from "../components/ui";
import { fmtPct, human, toast, useFetch } from "../lib";

export function Policy() {
  const info = useFetch(() => api.policy(), []);
  const [text, setText] = useState("");
  const [check, setCheck] = useState<{ valid: boolean; id?: string; error?: string; derived_breaker_threshold?: number } | null>(null);
  const gut = useRef<HTMLDivElement>(null);
  const loaded = info.data;
  const dirty = loaded ? text !== loaded.yaml_text : false;

  useEffect(() => {
    if (loaded) setText(loaded.yaml_text);
  }, [loaded]);

  // validate as you type, debounced
  useEffect(() => {
    if (!text) return;
    const t = window.setTimeout(() => api.validatePolicy(text).then(setCheck).catch(() => undefined), 450);
    return () => clearTimeout(t);
  }, [text]);

  const publish = async () => {
    const r = await api.publishPolicy(text);
    if (r.published) {
      toast(`Published ${r.policy}. New sessions use it; open calls keep their snapshot.`);
      info.reload();
    } else toast(r.last_error ?? "Rejected — the previous policy stays live", true);
  };
  const reset = async () => {
    const r = await api.resetPolicy();
    toast(r.reset ? `Reverted to the file on disk (${r.policy})` : r.last_error ?? "Reset failed", !r.reset);
    info.reload();
  };

  const lines = text.split("\n").length;

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", alignItems: "start" }}>
      <section className="panel">
        <header className="panel-h" style={{ alignItems: "center" }}>
          <h2>policies.yaml</h2>
          <span className="sub mono">{loaded?.id}</span>
          <div className="act">
            <button className="btn sm ghost" onClick={() => loaded && setText(loaded.yaml_text)} disabled={!dirty}>
              Discard edits
            </button>
            <button className="btn sm" onClick={reset}>Revert to disk</button>
            <button className="btn sm primary" onClick={publish} disabled={!dirty || !check?.valid}>
              Publish
            </button>
          </div>
        </header>
        <div className="panel-b col" style={{ gap: 10 }}>
          <div className="editor">
            <div className="gut" ref={gut}>
              {Array.from({ length: lines }, (_, i) => i + 1).join("\n")}
            </div>
            <textarea
              value={text}
              spellCheck={false}
              onChange={(e) => setText(e.target.value)}
              onScroll={(e) => gut.current && (gut.current.scrollTop = (e.target as HTMLTextAreaElement).scrollTop)}
              aria-label="Policy YAML"
            />
          </div>
          {check && (
            <div className={`note ${check.valid ? "good" : "bad"}`}>
              {check.valid ? (
                <>
                  Valid{dirty ? " — not published yet" : ""}. Compiles to <span className="mono">{check.id}</span>
                  {check.derived_breaker_threshold !== undefined && <>, breaker k = {check.derived_breaker_threshold}</>}.
                </>
              ) : (
                <pre className="mono small" style={{ margin: 0, whiteSpace: "pre-wrap", maxHeight: 160, overflow: "auto" }}>
                  {check.error}
                </pre>
              )}
            </div>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>
            Schema-checked with pydantic before it can go live. An invalid file keeps the last good policy; every call is pinned to the policy
            it started with.
          </p>
        </div>
      </section>

      {loaded && <Compiled p={loaded} />}
    </div>
  );
}

function Compiled({ p }: { p: PolicyInfo }) {
  const c = p.compiled_summary;
  const products = Object.entries(c.products);
  const max = 45;
  const ch = c.calling_hours;
  return (
    <div className="col" style={{ gap: 18 }}>
      <Panel title="Rate bands" sub="quotes outside the band are flagged">
        {products.map(([name, b]) => (
          <div className="band" key={name}>
            <span>{name.replace(/_/g, " ")}</span>
            <div className="track">
              {b.quotes_allowed ? (
                <div className="seg-b" style={{ left: `${(b.min_rate / max) * 100}%`, width: `${Math.max(0.6, ((b.max_rate - b.min_rate) / max) * 100)}%` }} />
              ) : (
                <span className="tiny muted" style={{ position: "absolute", top: 0 }}>no rate quotes allowed</span>
              )}
            </div>
            <span className="num small right">{b.quotes_allowed ? `${b.min_rate}–${b.max_rate}%` : "—"}</span>
          </div>
        ))}
        <div className="band" style={{ paddingTop: 0 }}>
          <span />
          <div className="row sp tiny muted mono">
            {[0, 15, 30, 45].map((t) => (
              <span key={t}>{t}%</span>
            ))}
          </div>
          <span />
        </div>
      </Panel>

      <Panel title="Classifier labels" sub={p.model_version}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Label → category</th>
              <th>Speaker</th>
              <th className="num">Threshold</th>
              <th className="num">Recall*</th>
            </tr>
          </thead>
          <tbody>
            {c.semantic_labels.map((l) => (
              <tr key={l.label}>
                <td>
                  {human(l.category)} <span className="sev">{l.severity}</span>
                </td>
                <td className="small ink2">{l.speaker}</td>
                <td className="num">
                  {l.effective_threshold.toFixed(2)}
                  {l.pinned_threshold === null && <span className="tiny muted"> auto</span>}
                </td>
                <td className="num">{fmtPct(l.calib_recall, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="tiny muted" style={{ margin: "10px 0 0" }}>
          *Classifier-only recall on unseen templates, before Tier 1 and the FSM add theirs. Thresholds are picked automatically for precision ≥
          0.98 and ≤ 1% false positives on hard negatives.
        </p>
      </Panel>

      <Panel title="Flow rules">
        <table className="tbl">
          <tbody>
            {c.fsm.precedence.map((r) => (
              <tr key={r.id}>
                <td className="small">
                  <span className="mono">{r.event}</span> requires <span className="mono">{(r.requires ?? []).join(" + ")}</span>
                </td>
                <td className="right"><span className="sev">{r.severity}</span></td>
              </tr>
            ))}
            <tr>
              <td className="small">Recording disclosure within the first 2 agent turns</td>
              <td className="right"><span className="sev">MEDIUM</span></td>
            </tr>
            <tr>
              <td className="small">A third party on the line resets verification and consent</td>
              <td className="right"><span className="sev">reset</span></td>
            </tr>
            <tr>
              <td className="small">
                {ch.call_types.join(", ")} calls only between {String(ch.start_hour).padStart(2, "0")}:00 and {String(ch.end_hour).padStart(2, "0")}:00 IST
              </td>
              <td className="right"><span className="sev">HIGH</span></td>
            </tr>
          </tbody>
        </table>
      </Panel>

      <Panel title="Phrase rules" sub="compiled to a single trie regex each">
        {c.lexical_rules.map((r) => (
          <div key={r.id} style={{ marginBottom: 12 }}>
            <div className="row" style={{ marginBottom: 6 }}>
              <b style={{ fontWeight: 600 }}>{human(r.category)}</b>
              <span className="sev">{r.severity}</span>
              <span className="tiny muted">
                {r.phrase_count} phrases{r.negatable ? " · negation-aware" : ""}
              </span>
            </div>
            <div className="row wrap" style={{ gap: 4 }}>
              {r.phrases.slice(0, 12).map((ph) => (
                <span key={ph} className="chip">{ph}</span>
              ))}
              {r.phrases.length > 12 && <span className="tiny muted">+{r.phrases.length - 12}</span>}
            </div>
          </div>
        ))}
      </Panel>
    </div>
  );
}
