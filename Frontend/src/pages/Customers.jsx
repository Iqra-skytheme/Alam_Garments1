import DeleteParty from "../components/DeleteParty";
import { useState } from "react";
import {
  Plus,
  Upload,
  Download,
  ChevronRight,
  Contact,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import Papa from "papaparse";
import { apiPost, apiPut } from "../services/api";
import { directory } from "../services/invoice";
import { csv, exportDocument } from "../services/exportService";
import {
  balance,
  fmt,
  today,
  roleName,
  partyMatch,
  urlOf,
  numberKey,
  duplicate,
} from "../utils/ledger";
import { Stats } from "../components/BookUI";

export default function Directory({
  book,
  role = "customers",
  initial = "all",
}) {
  const [q, search] = useState(""),
    [sort, order] = useState("Recent transaction"),
    [filter, select] = useState(
      initial === "pending" ? "Outstanding" : "Active",
    );
  const [importing, setImporting] = useState(false),
    [errors, setErrors] = useState([]);
  const label = roleName(role),
    list = book[role],
    sup = role === "suppliers";
  const value = (p) => balance(p, role);
  const overdue = (p) => value(p) > 0 && p.dueDate && p.dueDate < today();
  const pending = list.filter(overdue);
  const selected = list
    .filter(
      (p) =>
        partyMatch(p, q) &&
        (filter === "Archived"
          ? p.archived
          : filter === "Overdue"
            ? overdue(p)
            : filter === "Outstanding"
              ? value(p) > 0
              : filter === "Zero balance"
                ? value(p) === 0
                : filter === "Credit"
                  ? value(p) < 0
                  : filter === "All parties" || !p.archived),
    )
    .sort((a, b) =>
      sort === "A to Z"
        ? a.name.localeCompare(b.name)
        : sort === "Highest balance"
          ? value(b) - value(a)
          : sort === "Lowest balance"
            ? value(a) - value(b)
            : (b.lastTransactionDate || "").localeCompare(
                a.lastTransactionDate || "",
              ) || a.name.localeCompare(b.name),
    );
  const sum = (rows) => rows.reduce((s, p) => s + Math.max(0, value(p)), 0);
  const add = (data) => book.show({ mode: "party", role, data });
  async function restore(p) {
    try {
      if (p.partyId)
        await apiPost(
          urlOf(role, p.partyId) + "/transactions/" + p._id + "/restore",
          {},
        );
      else await apiPut(urlOf(role, p._id), { removed: false });
      await book.refresh();
      toast.success("Restored");
    } catch (e) {
      toast.error(e.message);
    }
  }
  async function importFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setErrors([]);
    try {
      const { data, errors } = Papa.parse(await file.text(), {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (key) => key.trim().toLowerCase(),
      });
      if (
        errors.length ||
        !data.length ||
        !("name" in data[0]) ||
        !("phone" in data[0])
      )
        throw Error("Use a CSV with name and phone headers.");
      const known = new Map(
        [
          ...book.customers,
          ...book.suppliers,
          ...book.bin.filter((x) => !x.partyId),
        ].map((p) => [numberKey(p.phone), p.name]),
      );
      const rejected = [];
      for (const [i, p] of data.entries()) {
        const phone = p.phone.replace(/^'/, "");
        try {
          const key = numberKey(phone);
          if (known.has(key)) throw Error(duplicate + " " + known.get(key));
          await apiPost("/" + role, {
            name: p.name,
            phone,
            address: p.address,
            email: p.email,
            notes: p.notes,
            city: p.city,
            business: p.business,
          });
          known.set(key, p.name);
        } catch (err) {
          rejected.push("Row " + (i + 2) + " · " + err.message);
        }
      }
      setErrors(rejected);
      await book.refresh();
      toast.info(
        data.length -
          rejected.length +
          " added, " +
          rejected.length +
          " skipped",
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setImporting(false);
    }
  }
  async function contact() {
    try {
      const [c] = await navigator.contacts.select(["name", "tel"], {
        multiple: false,
      });
      if (c) add({ name: c.name?.[0], phone: c.tel?.[0] });
    } catch {
      toast.error("Contact access unavailable.");
    }
  }
  const removed = book.bin.filter((x) => x.role === role),
    bin = removed.filter((x) => partyMatch(x, q)),
    currency = book.shopInfo.currency;
  return (
    <div className="ag ag-stack">
      <Stats
        items={[
          [label + "s", list.length],
          [
            sup ? "Payable" : "Receivable",
            currency + " " + fmt(sum(list)),
            sup ? "gave" : "got",
          ],
          [
            "Overdue · " + pending.length,
            currency + " " + fmt(sum(pending)),
            "gave",
          ],
          [
            "Credit",
            currency +
              " " +
              fmt(list.reduce((s, p) => s + Math.max(0, -value(p)), 0)),
          ],
        ]}
      />
      {!!book.duplicates.length && (
        <div className="ag-alert">
          Matching numbers require review.{" "}
          {book.duplicates
            .map((pair) => pair.map((p) => p.name).join(" / "))
            .join(", ")}
        </div>
      )}
      <section className="ag-panel ag-stack">
        <div className="ag-split">
          <h2>{label}s</h2>
          <div className="ag-row">
            {!!removed.length && filter !== "Recycle bin" && (
              <button
                onClick={() => {
                  search("");
                  select("Recycle bin");
                }}
              >
                <Trash2 /> Recycle bin ({removed.length})
              </button>
            )}
            {navigator.contacts?.select && (
              <button onClick={contact}>
                <Contact />
                Contacts
              </button>
            )}
            <label className="ag-btn">
              <Upload />
              {importing ? "Importing…" : "Import CSV"}
              <input
                type="file"
                hidden
                accept=".csv"
                disabled={importing}
                onChange={importFile}
              />
            </label>
            <button
              disabled={filter === "Recycle bin" || !selected.length}
              onClick={() =>
                csv(
                  selected.map(
                    ({
                      name,
                      phone,
                      email,
                      address,
                      city,
                      business,
                      notes,
                      ...p
                    }) => ({
                      name,
                      phone,
                      email,
                      address,
                      city,
                      business,
                      notes,
                      balance: value(p),
                      last: p.lastTransactionDate,
                    }),
                  ),
                  role,
                )
              }
            >
              <Download />
              CSV
            </button>
            {["xlsx", "pdf"].map((action) => (
              <button
                key={action}
                disabled={filter === "Recycle bin" || !selected.length}
                onClick={() =>
                  exportDocument(
                    directory(book.shopInfo, role, selected, filter),
                    action,
                  ).catch((e) => toast.error(e.message))
                }
              >
                <Download />
                {action === "xlsx" ? "Excel" : "PDF"}
              </button>
            ))}
            <button className="ag-primary" onClick={() => add({})}>
              <Plus />
              Add {label}
            </button>
          </div>
        </div>
        {errors.length > 0 && (
          <details className="ag-alert">
            <summary>
              {errors.length}{" "}
              {errors.length === 1 ? "skipped row" : "skipped rows"}
            </summary>
            {errors.map((x) => (
              <p key={x}>{x}</p>
            ))}
          </details>
        )}
        <div className="ag-tools">
          <label>
            Search
            <input
              type="search"
              placeholder="Name or mobile"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <label>
            Filter
            <select value={filter} onChange={(e) => select(e.target.value)}>
              {[
                "Active",
                "All parties",
                "Outstanding",
                "Overdue",
                "Zero balance",
                "Credit",
                "Archived",
                "Recycle bin",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Sort by
            <select value={sort} onChange={(e) => order(e.target.value)}>
              {[
                "Recent transaction",
                "A to Z",
                "Highest balance",
                "Lowest balance",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {filter === "Recycle bin" ? (
          bin.length ? (
            bin.map((p) => (
              <div className="ag-split" key={p._id}>
                <b>
                  {p.name} · {p.reference || p.phone}
                </b>
                <button
                  aria-label={
                    p.partyId
                      ? "Restore transaction " + p.reference
                      : "Restore " + label + " " + p.name
                  }
                  onClick={() => restore(p)}
                >
                  Restore
                </button>
              </div>
            ))
          ) : (
            <p>Recycle bin is empty.</p>
          )
        ) : selected.length ? (
          <div>
            {selected.map((p) => (
              <div className="ag-party-row" key={p._id}>
                <button
                  className="ag-party"
                  onClick={() => book.go(role, p._id)}
                >
                  {p.photo ? (
                    <img className="ag-face" alt="" src={p.photo} />
                  ) : (
                    <span className="ag-face">
                      {p.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div>
                    <b>{p.name}</b>
                    <small>
                      {p.phone}
                      {p.both ? " · Both roles" : ""}
                      {p.archived ? " · Archived" : ""}
                    </small>
                  </div>
                  <div className="ag-last">
                    <small>Last transaction</small>
                    {p.lastTransactionDate || "None"}
                  </div>
                  <div className="ag-amount">
                    <b
                      className={
                        value(p) ? (value(p) > 0 === sup ? "gave" : "got") : ""
                      }
                    >
                      {currency} {fmt(value(p))}
                    </b>
                    <small>
                      {overdue(p)
                        ? "Overdue " + p.dueDate
                        : value(p) > 0
                          ? sup
                            ? "Payable"
                            : "Receivable"
                          : value(p) < 0
                            ? "Credit"
                            : "Settled"}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
                <DeleteParty book={book} party={p} role={role} inDirectory />
              </div>
            ))}
          </div>
        ) : (
          <div className="ag-empty">No {role} match this view.</div>
        )}
      </section>
    </div>
  );
}
