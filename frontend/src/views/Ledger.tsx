import { useEffect, useState } from "react";
import { api, type MerkleProof, type TamperResult } from "../api";
import { ActionTag, Empty, Hash, Panel, Seg } from "../components/ui";
import { fmtInt, human, toast, useFetch } from "../lib";

const PAGE = 40;

export function Ledger({ openCall }: { openCall: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const page = useFetch(() => api.ledger(PAGE, offset, action, q), [offset, action, q], 4000);
  const verify = useFetch(() => api.ledgerVerify(), [], 6000);
  const [selSeq, setSelSeq] = useState<number | null>(null);
  const [proof, setProof] = useState<MerkleProof | null>(null);
  const [tamper, setTamper] = useState<TamperResult | null>(null);
  const [ckpt, setCkpt] = useState<{ hmac_sha256: string; length: number; head: string } | null>(null);

  useEffect(() => {
    if (selSeq === null) return;
    setProof(null);
    api.proof(selSeq).then(setProof, (e: Error) => toast(e.message, true));
  }, [selSeq]);
  useEffect(() => setOffset(0), [action, q]);

  const p = page.data;
  const v = verify.data;
  const total = p?.filtered_total ?? 0;

  return (
    <>
      <div className="kpis" style={{ gridTemplateColumns: "1fr 1fr 2fr 2fr" }}>
        <div className="kpi">
          <div className="label">Entries</div>
          <div className="v">{fmtInt(v?.length)}</div>
          <div className="d">segment {p?.segment_id ?? "—"}</div>
        </div>
        <div className="kpi">
          <div className="label">Chain</div>
          <div className="v" style={{ color: v && !v.ok ? "var(--halt-ink)" : undefined }}>{v ? (v.ok ? "Intact" : "Broken") : "—"}</div>
          <div className="d">{v && !v.ok ? `first bad entry #${v.first_bad_seq}` : "every link re-hashed"}</div>
        </div>
        <div className="kpi">
          <div className="label">Head hash</div>
          <div className="hash" style={{ marginTop: 10 }}>{v?.head ?? "—"}</div>
        </div>
        <div className="kpi">
          <div className="label">Merkle root</div>
          <div className="hash" style={{ marginTop: 10 }}>{v?.merkle_root ?? "—"}</div>
        </div>
      </div>

      <div className="grid g-side" style={{ alignItems: "start" }}>
        <Panel
          title="Entries"
          sub={`${fmtInt(total)} match`}
          actions={
            <>
              <input className="input" style={{ width: 200 }} placeholder="Call, agent or category" value={q} onChange={(e) => setQ(e.target.value)} />
              <Seg
                value={action}
                onChange={setAction}
                options={[
                  { v: "", label: "All" },
                  { v: "HALT", label: "Halt" },
                  { v: "ESCALATE", label: "Esc." },
                  { v: "FLAG", label: "Flag" },
                  { v: "PASS", label: "Pass" },
                ]}
              />
            </>
          }
          flush
        >
          {!p || p.entries.length === 0 ? (
            <Empty title="Ledger is empty">Every audited call appends one entry.</Empty>
          ) : (
            <>
              <div className="scroll">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>Call</th>
                      <th>Verdict</th>
                      <th>Findings</th>
                      <th>Prev → hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.entries.map((e) => (
                      <tr key={e.seq} className={`click ${selSeq === e.seq ? "sel" : ""}`} onClick={() => setSelSeq(e.seq)}>
                        <td className="num muted">{e.seq}</td>
                        <td>
                          <div className="mono">{e.payload.call_id}</div>
                          <div className="tiny muted mono">{e.payload.agent_id}</div>
                        </td>
                        <td><ActionTag a={e.payload.action} /></td>
                        <td className="small ink2">
                          {e.payload.violations.length ? Array.from(new Set(e.payload.violations.map((x) => human(x.category)))).join(", ") : <span className="muted">—</span>}
                        </td>
                        <td>
                          <Hash h={e.prev_hash} n={8} /> <span className="muted">→</span> <Hash h={e.entry_hash} n={8} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row sp" style={{ padding: "10px 12px", borderTop: "1px solid var(--rule)" }}>
                <span className="small muted">
                  {offset + 1}–{Math.min(total, offset + PAGE)} of {fmtInt(total)}
                </span>
                <div className="row">
                  <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</button>
                  <button className="btn sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Older</button>
                </div>
              </div>
            </>
          )}
        </Panel>

        <div className="col" style={{ gap: 18 }}>
          <Panel title="Inclusion proof" sub={selSeq !== null ? `entry #${selSeq}` : "select an entry"}>
            {selSeq === null ? (
              <div className="small muted">Pick a row to prove it is part of the current Merkle root without revealing any other entry.</div>
            ) : !proof ? (
              <div className="small muted">Computing…</div>
            ) : (
              <div className="col" style={{ gap: 10 }}>
                <div className="row sp">
                  <span className={`tag ${proof.verified ? "PASS" : "HALT"}`}>{proof.verified ? "PROOF VALID" : "PROOF FAILED"}</span>
                  <a href="#" className="small" onClick={(e) => (e.preventDefault(), openCall(proof.call_id))}>
                    {proof.call_id}
                  </a>
                </div>
                <ol className="proof">
                  <li>
                    <span className="label">leaf</span>
                    <Hash h={proof.entry_hash} n={24} />
                  </li>
                  {proof.proof.map((s) => (
                    <li key={s.level}>
                      <span className="label">L{s.level} {s.side === "L" ? "◂" : "▸"}</span>
                      <Hash h={s.sibling_hash} n={24} />
                    </li>
                  ))}
                  <li className="root">
                    <span className="label">root</span>
                    <Hash h={proof.merkle_root} n={24} />
                  </li>
                </ol>
                <div className="tiny muted">
                  {proof.proof.length} sibling hashes for a tree of {fmtInt(proof.tree_size)} leaves (⌈log₂ n⌉).
                </div>
              </div>
            )}
          </Panel>

          <Panel title="Tamper drill" sub="edits a copy, never the live chain">
            <div className="col" style={{ gap: 10 }}>
              <p className="small muted" style={{ margin: 0 }}>
                Flips the verdict on one entry (HALT ↔ PASS) and re-verifies the chain from genesis.
              </p>
              <div className="row">
                <button className="btn" onClick={() => api.tamper(selSeq ?? undefined).then(setTamper, (e: Error) => toast(e.message, true))}>
                  Forge {selSeq !== null ? `entry #${selSeq}` : "a middle entry"}
                </button>
              </div>
              {tamper && (
                <div className={`note ${tamper.detected ? "good" : "bad"}`}>
                  {tamper.detected ? (
                    <>
                      Detected. Entry <span className="mono">#{tamper.tampered_seq}</span> was changed from {tamper.original_action} to {tamper.forged_action};
                      the chain fails at <span className="mono">#{tamper.first_bad_seq}</span>.
                    </>
                  ) : (
                    <>Not detected — this should never happen.</>
                  )}
                  <div className="tiny" style={{ marginTop: 6 }}>
                    stored <Hash h={tamper.original_hash} n={16} /> ≠ recomputed <Hash h={tamper.recomputed_hash} n={16} />
                  </div>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="External anchor" sub="HMAC checkpoint for WORM storage">
            <div className="col" style={{ gap: 10 }}>
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => api.checkpoint().then(setCkpt, (e: Error) => toast(e.message, true))}>
                Create checkpoint
              </button>
              {ckpt && (
                <dl className="kv small">
                  <dt>Length</dt>
                  <dd className="mono">{fmtInt(ckpt.length)}</dd>
                  <dt>Head</dt>
                  <dd><Hash h={ckpt.head} n={24} /></dd>
                  <dt>HMAC</dt>
                  <dd><Hash h={ckpt.hmac_sha256} n={24} /></dd>
                </dl>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
