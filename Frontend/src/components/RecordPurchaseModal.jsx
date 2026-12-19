import { useState, useEffect } from "react";
import Modal from "./Modal";
import { Field, Photo, Actions } from "./BookUI";
import { apiGet, apiPost, apiPut, apiDelete } from "../services/api";
import { sendTransactionEmail } from "../services/emailService";
import { exportStatement } from "../services/exportService";
import {
  fmt,
  range,
  today,
  statement,
  urlOf,
  roleName,
  whatsapp,
} from "../utils/ledger";
import { toast } from "sonner";

function newSubmissionId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function showSmsResult(sms, url, transaction) {
  const id = "sms-" + transaction._id;
  const options = {
    id,
    duration: 6500,
    description: transaction.billNumber || transaction.reference,
  };
  if (!sms || sms.status === "skipped") return;
  if (sms.status === "failed") return toast.error(sms.message, options);
  if (sms.status !== "queued") return toast.warning(sms.message, options);
  toast.info(sms.message, options);
  if (sms.tracking === false) return;
  // Poll the authenticated, read-only status URL. Never repeat the transaction POST.
  for (const delay of [3000, 7000, 15000]) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const result = await apiGet(url + "/" + transaction._id + "/sms-status");
      if (["sent", "delivered"].includes(result.status))
        return toast.success(result.message, options);
      if (result.status === "failed")
        return toast.error(result.message, options);
    } catch {
      /* A status check cannot change a saved transaction. */
    }
  }
  toast.info("SMS confirmation pending. Check TextBee history.", options);
}

export default function EntryModal({
  book,
  mode,
  id,
  role: initialRole,
  type,
  amount,
  t,
  close,
}) {
  const [detail, view] = useState(mode === "detail");
  const [submissionId] = useState(newSubmissionId);
  const [sendSms, setSendSms] = useState(true);
  const [form, set] = useState({
    type: t?.kind || type,
    date: t?.date || today(),
    amount: t ? t.gave || t.got : amount,
    reference: t?.ref || "",
    description:
      t?.kind === "Opening Balance"
        ? "Opening balance"
        : t?.rawDescription || "",
    paymentMethod: t?.paymentMethod || "Cash",
    item: t?.item || "",
    quantity: t?.quantity,
    purchasePrice: t?.purchasePrice,
    amountPaid: t?.amountPaid || 0,
  });
  const [pid, select] = useState(t?.pid || id || "");
  const [zoom, enlarge] = useState(false),
    [saving, wait] = useState(false),
    [error, setError] = useState("");
  const [uploading, busy] = useState(false);
  const [loading, load] = useState(!!t?.hasBill);
  const role = t?.role || initialRole;
  const url = urlOf(role, pid) + "/transactions" + (t ? "/" + t._id : "");
  const party = book[role].find((x) => x._id === pid);
  const { currency } = book.shopInfo;
  useEffect(() => {
    if (!t?.hasBill) return;
    let active = true;
    apiGet(url + "/bill")
      .then(({ bill }) => {
        if (active) set((x) => ({ ...x, bill }));
      })
      .catch((err) => setError(err.message))
      .finally(() => load(false));
    return () => {
      active = false;
    };
  }, [url, t]);
  function field(name, label, attrs = {}) {
    return <Field data={form} set={set} name={name} label={label} {...attrs} />;
  }
  const numeric = { type: "number", min: 0.01, step: 0.01, required: true };
  const smsEligible = !t && ["Gave", "Got"].includes(form.type);
  const purchase = form.type === "Purchase",
    stock = purchase || form.type === "Purchase Return";
  async function save(e) {
    e.preventDefault();
    if (!party || saving || loading || uploading) return;
    wait(true);
    setError("");
    try {
      const result = t
        ? await apiPut(url, form)
        : await apiPost(
            url,
            smsEligible ? { ...form, submissionId, sendSms } : form,
          );
      close();
      toast.success("Transaction saved");
      if (smsEligible && sendSms)
        void showSmsResult(result.sms, url, result.transaction);
      if (!t && party.email) {
        const x = result.transaction;
        sendTransactionEmail({
          toEmail: party.email,
          toName: party.name,
          recipientType: roleName(role),
          transactionType: form.type,
          amount: x.amount || x.debit || x.credit,
          date: x.date,
          description: x.description || x.item,
          updatedBalance: result.updatedBalance,
          previousBalance: result.previousBalance,
          currency,
          billNumber: x.billNumber || x.reference,
          shopInfo: book.shopInfo,
        }).then((r) => {
          if (!r.success) toast.info(r.message || "Email unavailable");
        });
      }
      await book.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      wait(false);
    }
  }
  async function remove() {
    if (
      !confirm(
        "Move this transaction to the recycle bin and recalculate balances?",
      )
    )
      return;
    wait(true);
    try {
      await apiDelete(url);
      close();
      await book.refresh();
      toast.success("Entry moved to recycle bin");
    } catch (e) {
      setError(e.message);
    } finally {
      wait(false);
    }
  }
  async function receipt() {
    try {
      const data = await apiGet("/reports?role=" + role + "&id=" + pid);
      await exportStatement(
        statement(data, role, pid, range("Today", t.date), t._id),
        "pdf",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal
      isOpen
      title={
        detail ? "Transaction details" : (t ? "Edit " : "Record ") + form.type
      }
      maxWidth="600px"
      onClose={() => {
        if (!saving) close();
      }}
    >
      <div className="ag ag-stack">
        {error && (
          <div role="alert" className="ag-alert">
            {error}
          </div>
        )}
        {detail ? (
          <>
            <div className="ag-split">
              <button
                onClick={() => {
                  close();
                  book.go(role, pid);
                }}
              >
                {party.name}
              </button>
              <b>{t.date}</b>
            </div>
            <h3>{t.description}</h3>
            <small>
              {t.ref} · {t.paymentMethod || t.kind}
            </small>
            {!!t.gave && (
              <h2 className="gave">
                Gave {currency} {fmt(t.gave)}
              </h2>
            )}
            {!!t.got && (
              <h2 className="got">
                Got {currency} {fmt(t.got)}
              </h2>
            )}
            {loading
              ? "Loading bill…"
              : form.bill && (
                  <>
                    <div className="ag-bill">
                      <img
                        style={{
                          width: zoom ? "200%" : "100%",
                          maxWidth: "none",
                        }}
                        alt="Attached bill"
                        src={form.bill}
                      />
                    </div>
                    <div className="ag-row">
                      <button onClick={() => enlarge(!zoom)}>
                        {zoom ? "Fit image" : "Zoom in"}
                      </button>
                      <a
                        className="ag-btn"
                        href={form.bill}
                        download={
                          "Bill-" +
                          t.ref +
                          "." +
                          form.bill.split(";")[0].split("/")[1]
                        }
                      >
                        Download bill
                      </a>
                    </div>
                  </>
                )}
            <div className="ag-row">
              <button onClick={receipt}>Receipt PDF</button>
              <button
                onClick={() =>
                  whatsapp(
                    party.phone,
                    [
                      "Alam Garments",
                      party.name,
                      t.date,
                      t.ref,
                      t.description,
                      "Gave " + currency + " " + fmt(t.gave),
                      "Got " + currency + " " + fmt(t.got),
                    ].join("\n"),
                  )
                }
              >
                Share transaction
              </button>
              {!party.archived && (
                <>
                  <button onClick={() => view(false)}>Edit</button>
                  <button disabled={saving} className="gave" onClick={remove}>
                    Delete
                  </button>
                </>
              )}
            </div>
            <details>
              <summary>Audit history</summary>
              {!t.history?.length && (
                <p>Recorded before audit history was enabled.</p>
              )}
              {t.history?.map((h) => (
                <p key={h._id}>
                  {new Date(h.at).toLocaleString()} · {h.action}{" "}
                  {h.before &&
                    " · Previous " +
                      h.before.date +
                      " / " +
                      (h.before.reference || h.before.billNumber) +
                      " / " +
                      fmt(h.before.amount || h.before.debit || h.before.credit)}
                </p>
              ))}
            </details>
          </>
        ) : (
          <form className="ag ag-stack" onSubmit={save}>
            {pid && (id || t) ? (
              <b>
                {party?.name} · {party?.phone}
              </b>
            ) : (
              <label>
                {roleName(role)}
                <select
                  required
                  value={pid}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Choose a party</option>
                  {book[role]
                    .filter((p) => !p.archived)
                    .map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} · {p.phone}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {!stock && form.type !== "Opening Balance" && (
              <Actions onClick={(kind) => set({ ...form, type: kind })} />
            )}
            {stock && (
              <>
                {field("item", "Item", { required: true })}
                {field("quantity", "Quantity", numeric)}
              </>
            )}
            {purchase ? (
              <>
                {field("purchasePrice", "Unit price", numeric)}
                {field("amountPaid", "Paid now", {
                  ...numeric,
                  required: false,
                  min: 0,
                  max: form.quantity * form.purchasePrice || undefined,
                })}
                <b>
                  Total {currency} {fmt(form.quantity * form.purchasePrice)}
                </b>
              </>
            ) : (
              field("amount", form.type + " amount (" + currency + ")", numeric)
            )}
            <div className="ag-grid">
              {field("date", "Transaction date", {
                type: "date",
                required: true,
                max: today(),
              })}
              {field("reference", "Bill reference", {
                placeholder: "Automatic",
                maxLength: 80,
              })}
            </div>
            {field("description", "Description")}
            <label>
              Method
              <select
                value={form.paymentMethod}
                onChange={(e) =>
                  set({ ...form, paymentMethod: e.target.value })
                }
              >
                {[
                  ...new Set([
                    "Cash",
                    "Bank Transfer",
                    "JazzCash",
                    "Easypaisa",
                    "Cheque",
                    "Khata Credit",
                    "Card",
                    "Other",
                    form.paymentMethod,
                  ]),
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {loading ? (
              "Loading image…"
            ) : (
              <Photo
                onBusy={busy}
                value={form.bill}
                onChange={(bill) => set((v) => ({ ...v, bill }))}
              />
            )}
            {smsEligible && (
              <label className="ag-sms">
                <input
                  type="checkbox"
                  checked={sendSms}
                  disabled={saving}
                  onChange={(event) => setSendSms(event.target.checked)}
                />
                Send SMS Notification
              </label>
            )}
            <button
              className="ag-primary"
              disabled={uploading || loading || saving || !party}
            >
              {saving ? "Saving…" : "Save transaction"}
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}
