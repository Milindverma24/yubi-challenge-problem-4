import { useState } from "react";
import { api } from "../api";
import { Panel, Seg } from "../components/ui";
import { useFetch } from "../lib";
import { RecentTable } from "./Overview";

export function Calls({ openCall }: { openCall: (id: string) => void }) {
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const [live, setLive] = useState(true);
  const { data, error, reload } = useFetch(() => api.recent(200, action, q), [action, q, live], live ? 2500 : undefined);

  return (
    <Panel
      title="Audited calls"
      sub={data ? `${data.length} shown · newest first` : ""}
      actions={
        <>
          <input
            className="input"
            style={{ width: 260 }}
            placeholder="Search call, agent or category"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search"
          />
          <Seg
            label="Filter by verdict"
            value={action}
            onChange={setAction}
            options={[
              { v: "", label: "All" },
              { v: "HALT", label: "Halt" },
              { v: "ESCALATE", label: "Escalate" },
              { v: "FLAG", label: "Flag" },
              { v: "PASS", label: "Pass" },
            ]}
          />
          <button className="btn sm" onClick={() => setLive(!live)} aria-pressed={live}>
            {live ? "Pause" : "Resume"}
          </button>
          {!live && (
            <button className="btn sm ghost" onClick={reload}>
              Refresh
            </button>
          )}
        </>
      }
      flush
    >
      {error && <div className="note bad" style={{ margin: 12 }}>{error}</div>}
      <div style={{ maxHeight: "calc(100vh - 190px)", overflow: "auto" }}>
        <RecentTable rows={data ?? []} openCall={openCall} />
      </div>
    </Panel>
  );
}
