import { useState, useEffect } from "react";
import { Download, Printer, Share2, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Period } from "../components/BookUI";
import { apiGet } from "../services/api";
import { range, statement, partyMatch, roleName, fmt } from "../utils/ledger";
import Invoice from "../components/Invoice";
import { exportStatement } from "../services/exportService";

function Analytics({ report: r, go }) {
  const months = new Map(),
    items = new Map();
  for (const t of r.rows) {
    const month = t.date.slice(0, 7);
    const m = months.get(month) || [0, 0];
    months.set(month, [m[0] + t.gave, m[1] + t.got]);
    if (t.kind === "Purchase")
      items.set(t.item, (items.get(t.item) || 0) + t.got);
  }
  return (
    <div className="ag-panel ag-stack">
      <h3>Monthly activity</h3>
      {r.role === "customers" && r.gave > 0 && (
        <small>Collection rate · {fmt((r.got / r.gave) * 100)}%</small>
      )}
      {[...months].reverse().map(([k, [g, h]]) => (
        <div key={k} className="ag-row">
          <b>{k}</b>
          <div className="ag-meter">
            <i style={{ width: (g + h ? (100 * g) / (g + h) : 0) + "%" }} />
          </div>
          <span className="gave">Gave {fmt(g)}</span>
          <span className="got">Got {fmt(h)}</span>
        </div>
      ))}
      {!!items.size && (
        <>
          <h3>Purchases by item</h3>
          {[...items].map(([item, n]) => (
            <div key={item}>
              {item} · {fmt(n)}
            </div>
          ))}
        </>
      )}
      {r.party && (
        <button onClick={() => go(r.role, r.party._id)}>Open profile</button>
      )}
    </div>
  );
}
export default function Reports({ book, initial }) {
  const [role, setRole] = useState(initial?.role || "customers");
  const [period, setPeriod] = useState(initial?.period || range());
  const [query, setQuery] = useState("");
  const [id, setId] = useState(initial?.id || "");
  const [response, setResponse] = useState(null);
  const key = JSON.stringify([role, id, period, query]);
  const report = response?.key === key ? response.report : null;
  const error = response?.key === key ? response.error : "";
  const [busy, setBusy] = useState(false);
  const choices = book[role]
    .filter((p) => partyMatch(p, query))
    .sort((a, b) => a.name.localeCompare(b.name));
  const valid = id ? choices.some((p) => p._id === id) : !query;
  const path =
    "/reports" + (id ? "?role=" + role + "&id=" + encodeURIComponent(id) : "");
  useEffect(() => {
    let live = true;

    if (valid)
      apiGet(path)
        .then((data) => {
          if (live)
            setResponse({ report: statement(data, role, id, period), key });
        })
        .catch((e) => {
          if (live) setResponse({ error: e.message, key });
        });
    return () => {
      live = false;
    };
  }, [valid, path, role, id, period, key]);
  async function output(action) {
    setBusy(true);
    try {
      const fresh = statement(await apiGet(path), role, id, period);
      if (JSON.stringify(fresh) !== JSON.stringify(report)) {
        setResponse({ report: fresh, key });
        toast.info(
          "The ledger changed. Review the refreshed statement before exporting.",
        );
        return;
      }
      if (action === "print") window.print();
      else await exportStatement(fresh, action);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }
  const label = roleName(role);
  return (
    <div className="ag ag-stack">
      <div className="ag-panel ag-stack no-print">
        <div className="ag-split">
          <div className="ag-switch">
            {["customers", "suppliers"].map((x) => (
              <button
                key={x}
                aria-pressed={x === role}
                onClick={() => {
                  setRole(x);
                  setId("");
                  setQuery("");
                }}
              >
                {roleName(x)}s
              </button>
            ))}
          </div>
          <small>
            {book[role].length} registered {role}
          </small>
        </div>
        <div className="ag-tools">
          <label>
            Find {label.toLowerCase()}
            <input
              type="search"
              value={query}
              placeholder="Name or mobile"
              onChange={(e) => {
                setQuery(e.target.value);
                setId("");
              }}
            />
          </label>
          <label>
            {label}
            <select value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">
                {query ? "Select a match" : "All " + role}
              </option>
              {choices.map((p) => (
                <option value={p._id} key={p._id}>
                  {p.name} · {p.phone}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Period value={period} onChange={setPeriod} />
      </div>
      {!valid || error || !report ? (
        <div className="ag-panel">
          {error ||
            (!valid
              ? choices.length
                ? "Select a registered party above."
                : "No matching registered party."
              : "Loading statement…")}
        </div>
      ) : (
        <>
          <div className="ag-row no-print">
            {[
              ["pdf", Download, "Download PDF"],
              ["xlsx", FileSpreadsheet, "Download Excel"],
              ["print", Printer, "Print"],
              ["share", Share2, "WhatsApp"],
              ["csv", Download, "CSV"],
            ].map(([key, Icon, text]) => (
              <button
                key={key}
                className={key === "pdf" ? "ag-primary" : ""}
                disabled={busy}
                onClick={() => output(key)}
              >
                <Icon />
                {text}
              </button>
            ))}
          </div>
          <Invoice report={report} />
          {!!report.rows.length && <Analytics report={report} go={book.go} />}
        </>
      )}
    </div>
  );
}
