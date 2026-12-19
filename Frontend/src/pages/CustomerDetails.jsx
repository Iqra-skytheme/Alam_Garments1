import DeleteParty from "../components/DeleteParty";
import { useState } from "react";
import {
  ArrowLeft,
  Phone,
  MessageCircle,
  Bell,
  FileText,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { apiPut } from "../services/api";
import {
  balance,
  fmt,
  statement,
  today,
  numberKey,
  range,
  whatsapp,
  urlOf,
  roleName,
} from "../utils/ledger";
import { Stats, Actions } from "../components/BookUI";
import { History } from "./Transactions";
import Modal from "../components/Modal";

export default function Profile({ book, role = "customers", id }) {
  const [period, set] = useState(range()),
    [message, compose] = useState(null),
    [busy, wait] = useState(false);
  const p = book[role].find((x) => x._id === id);
  const back = () => book.navigate(role);
  if (!p)
    return (
      <div className="ag ag-panel">
        Party unavailable. <button onClick={back}>Back to directory</button>
      </div>
    );
  const sup = role === "suppliers",
    other = sup ? "customers" : "suppliers",
    due = balance(p, role),
    currency = book.shopInfo.currency;
  const rows = statement(book, role, id, range(), null, true).rows;
  const r = statement(book, role, id, period);
  const open = (type, amount) =>
    book.show({ mode: "entry", role, id, type, amount });
  const payable = due > 0 === sup;
  const debt = currency + " " + fmt(Math.abs(due));
  const reminder =
    "Hello " +
    p.name +
    ", " +
    (payable
      ? "Alam Garments has a payment of " +
        debt +
        " due to you. Please confirm your payment details."
      : "This is a reminder from Alam Garments about your outstanding balance of " +
        debt +
        ". Please arrange payment.") +
    (p.dueDate ? " Due date " + p.dueDate + "." : "") +
    " Thank you.\nAlam Garments · " +
    (book.shopInfo.phone || "");
  async function update(fields) {
    if (
      fields.both &&
      !confirm("Add the " + roleName(other) + " role to this same party?")
    )
      return;
    wait(true);
    try {
      const url = urlOf(role, id);
      await apiPut(url, fields);
      await book.refresh();
      toast.success("Party updated");
    } catch (e) {
      toast.error(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="ag ag-stack">
      <div className="ag-split">
        <button onClick={back}>
          <ArrowLeft />
          {roleName(role)}s
        </button>
        <button
          className="ag-primary"
          onClick={() => book.report({ id, role, period })}
        >
          <FileText />
          Invoice / Statement
        </button>
      </div>
      <section className="ag-panel ag-stack">
        <div className="ag-split">
          <div className="ag-row">
            {p.photo ? (
              <img className="ag-face" src={p.photo} alt="" />
            ) : (
              <span className="ag-face">{p.name[0]}</span>
            )}
            <div>
              <h2>{p.name}</h2>
              <small>
                {p.phone} · {roleName(role)}
              </small>
            </div>
          </div>
          <div className="ag-amount">
            <h2 className={!due ? "" : payable ? "gave" : "got"}>{debt}</h2>
            <small>
              {!due ? "Settled" : payable ? "You owe" : "You will receive"}
            </small>
          </div>
        </div>
        <div className="ag-row">
          <a className="ag-btn" href={"tel:+" + numberKey(p.phone)}>
            <Phone />
            Call
          </a>
          <button
            onClick={() =>
              whatsapp(
                p.phone,
                "Hello " + p.name + ", greetings from Alam Garments.",
              )
            }
          >
            <MessageCircle />
            WhatsApp
          </button>
          <button disabled={!due} onClick={() => compose(reminder)}>
            <Bell />
            Reminder
          </button>
          <button onClick={() => book.show({ mode: "party", role, data: p })}>
            <Pencil />
            Edit profile
          </button>
          <DeleteParty book={book} party={p} role={role} disabled={busy} />
          {p.both ? (
            <button onClick={() => book.go(other, id)}>
              View {roleName(other)} ledger
            </button>
          ) : (
            <button disabled={busy} onClick={() => update({ both: true })}>
              Add {roleName(other)} role
            </button>
          )}
        </div>
        <div className="ag-split">
          <small>
            {[p.business, p.notes, p.address, p.city, p.email]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <strong
            className={due && p.dueDate && p.dueDate < today() ? "gave" : ""}
          >
            {p.dueDate ? "Due " + p.dueDate : "No due date"}
          </strong>
        </div>
        <div className="ag-row">
          <small>
            {rows.length} entries · Last activity{" "}
            {p.lastTransactionDate || "None"} ·{" "}
            {rows.filter((t) => t.hasBill).length} bills
          </small>
        </div>
        {p.archived ? (
          <button disabled={busy} onClick={() => update({ archived: false })}>
            Restore archived party
          </button>
        ) : (
          <>
            <Actions onClick={(type) => open(type)} />
            <div className="ag-row">
              {!!due && (
                <button
                  onClick={() => open(payable ? "Gave" : "Got", Math.abs(due))}
                >
                  Settle balance
                </button>
              )}
              {sup && (
                <>
                  <button onClick={() => open("Purchase")}>
                    Record purchase
                  </button>
                  <button onClick={() => open("Purchase Return")}>
                    Purchase return
                  </button>
                </>
              )}
              {!rows.some((t) => t.opening) && (
                <button onClick={() => open("Opening Balance")}>
                  Opening balance
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <Stats
        items={[
          ["Opening", r.opening],
          ["Total Gave", r.gave, "gave"],
          ["Total Got", r.got, "got"],
          ["Closing", r.closing],
        ]}
      />
      <History
        book={{ ...book, profileRows: rows }}
        role={role}
        id={id}
        period={period}
        onChange={set}
      />
      <details className="ag-panel">
        <summary>Activity and account options</summary>
        {[...(p.activity || [])].reverse().map((x) => (
          <p key={x._id}>
            {new Date(x.at).toLocaleString()} · {x.action}
          </p>
        ))}
        <div className="ag-row">
          {!p.archived && (
            <button disabled={busy} onClick={() => update({ archived: true })}>
              Archive party
            </button>
          )}
        </div>
      </details>
      {message !== null && (
        <Modal isOpen onClose={() => compose(null)} title="Payment reminder">
          <div className="ag ag-stack">
            <label>
              Message
              <textarea
                rows="7"
                value={message}
                onChange={(e) => compose(e.target.value)}
              />
            </label>
            <button
              className="ag-green"
              disabled={!message.trim()}
              onClick={() => whatsapp(p.phone, message)}
            >
              Open WhatsApp
            </button>
            <a
              className="ag-btn"
              href={
                "sms:+" +
                numberKey(p.phone) +
                "?body=" +
                encodeURIComponent(message)
              }
            >
              Open SMS
            </a>
          </div>
        </Modal>
      )}
    </div>
  );
}
