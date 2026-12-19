import { useState } from "react";
import { Paperclip, ChevronRight } from "lucide-react";
import { Period, Stats, Actions } from "../components/BookUI";
import { range, entries, fmt, roleName, partyMatch } from "../utils/ledger";
export function History({ book, role, id, period, onChange, initial = "all" }) {
  const [q, search] = useState(""),
    [kind, filter] = useState(
      { Udhaar: "Gave", Jama: "Got" }[initial] || initial,
    ),
    [method, choose] = useState("All methods");
  const all =
    book.profileRows ||
    (role === "both"
      ? ["customers", "suppliers"].flatMap((r) => entries(book, r))
      : entries(book, role, id));
  const rows = all
    .filter(
      (t) =>
        (!period.start || t.date >= period.start) &&
        (!period.end || t.date <= period.end) &&
        (kind === "all" ||
          kind === t.kind ||
          (kind === "Gave" && t.gave) ||
          (kind === "Got" && t.got) ||
          (kind === "Payments" &&
            (t.role === "customers"
              ? t.kind === "Got"
              : t.kind === "Gave" || (t.kind === "Purchase" && t.gave)))) &&
        (method === "All methods" || method === t.paymentMethod) &&
        (partyMatch(t.party, q) ||
          [t.ref, t.description, t.kind, t.date, t.gave, t.got]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase())),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        String(b.createdAt).localeCompare(String(a.createdAt)) ||
        b._id.localeCompare(a._id),
    );
  return (
    <div className="ag-panel ag-stack">
      <div className="ag-split">
        <h3>Transactions · {rows.length}</h3>
        {!id && role !== "both" && (
          <Actions
            onClick={(type) => book.show({ mode: "entry", role, type })}
          />
        )}
      </div>
      <div className="ag-tools">
        <label>
          Search ledger
          <input
            type="search"
            value={q}
            placeholder="Name, bill or description"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Direction
          <select value={kind} onChange={(e) => filter(e.target.value)}>
            <option value="all">All entries</option>
            {[
              "Gave",
              "Got",
              "Payments",
              "Opening Balance",
              ...(role === "customers" ? [] : ["Purchase", "Purchase Return"]),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Method
          <select value={method} onChange={(e) => choose(e.target.value)}>
            {[
              "All methods",
              ...new Set(all.map((t) => t.paymentMethod).filter(Boolean)),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <Period value={period} onChange={onChange} />
      {!id && (
        <Stats
          items={[
            [
              "Gave · " + book.shopInfo.currency,
              rows.reduce((s, t) => s + t.gave, 0),
              "gave",
            ],
            [
              "Got · " + book.shopInfo.currency,
              rows.reduce((s, t) => s + t.got, 0),
              "got",
            ],
          ]}
        />
      )}
      {rows.length ? (
        <div>
          {rows.map((t) => (
            <button
              key={t._id}
              className="ag-party ag-entry"
              onClick={() => book.show({ mode: "detail", t })}
            >
              <div>
                <b>
                  {!id ? t.party.name : t.description}{" "}
                  {t.hasBill && <Paperclip aria-label="Bill attached" />}
                </b>
                <small>
                  {t.date} · {t.ref} · {t.kind}
                  {!id ? " · " + roleName(t.role) : ""}
                </small>
              </div>
              <div className="ag-amount">
                {!!t.gave && <b className="gave">↗ Gave {fmt(t.gave)}</b>}
                {!!t.got && <b className="got">↙ Got {fmt(t.got)}</b>}
                {id && <small>Balance {fmt(t.running)}</small>}
              </div>
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <div className="ag-empty">No transactions in this view.</div>
      )}
    </div>
  );
}
export default function Transactions({ book, initial }) {
  const [role, change] = useState("customers"),
    [period, set] = useState(range());
  return (
    <div className="ag ag-stack">
      <div className="ag-switch">
        {["customers", "suppliers", "both"].map((x) => (
          <button key={x} aria-pressed={role === x} onClick={() => change(x)}>
            {x === "both" ? "All" : roleName(x) + "s"}
          </button>
        ))}
      </div>
      <History
        key={role}
        book={book}
        role={role}
        period={period}
        onChange={set}
        initial={role === "customers" ? initial : "all"}
      />
    </div>
  );
}
