import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { countries, mobileParts, fullMobile } from "../utils/mobile";
import { toast } from "sonner";
import Modal from "./Modal";
import { Photo, Field } from "./BookUI";
import { apiPost, apiPut } from "../services/api";
import { numberKey, duplicate, roleName, today } from "../utils/ledger";
export default function PartyModal({ book, role, data = {}, close }) {
  const [p, set] = useState({ ...data }),
    [busy, wait] = useState(false),
    [existing, conflict] = useState(null),
    [error, showError] = useState("");
  const label = roleName(role),
    id = p._id;
  const [mobile, setMobile] = useState(() =>
    mobileParts(data.phone, "PK", true),
  );
  const [changed, setChanged] = useState(false);
  const phone = id && !changed ? data.phone : fullMobile(mobile);
  const key = numberKey(phone);
  function updateMobile(next) {
    setMobile(next);
    setChanged(true);
    conflict(null);
    showError("");
  }
  const match =
    key &&
    (["customers", "suppliers"]
      .flatMap((r) =>
        book[r].map((x) => ({
          id: x._id,
          name: x.name,
          phone: x.phone,
          role: r,
        })),
      )
      .concat(
        book.bin
          .filter((x) => !x.partyId)
          .map((x) => ({ ...x, id: x._id, removed: true })),
      )
      .find((x) => x.id !== id && numberKey(x.phone) === key) ||
      existing);
  const field = (name, label, props = {}) => (
    <Field
      name={name}
      label={label}
      data={p}
      set={(v) => {
        set(v);
        conflict(null);
        showError("");
      }}
      {...props}
    />
  );
  async function submit(e) {
    e.preventDefault();
    if (match || busy) return;
    if (!p.name?.trim()) return showError("Enter a full name.");
    if (!key)
      return showError(
        mobile.country === "PK"
          ? "Enter a Pakistani mobile number like 300 1234567."
          : "Enter a valid number for the selected country code.",
      );
    const payload = { ...p, phone };
    wait(true);
    try {
      const saved = id
        ? await apiPut("/" + role + "/" + id, payload)
        : await apiPost("/" + role, payload);
      close();
      await book.refresh();
      book.go(role, saved._id);
      toast.success(label + " saved");
    } catch (err) {
      conflict(err.existing);
      showError(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      isOpen
      title={(id ? "Edit " : "Add ") + label}
      onClose={close}
      maxWidth="620px"
    >
      <form className="ag ag-stack" onSubmit={submit}>
        {field("name", "Full Name", { required: true, maxLength: 120 })}
        <div className="ag-phone">
          <label>
            Country code
            <span className="ag-dial">
              <select
                aria-label="Country code"
                value={mobile.country}
                onChange={(e) =>
                  updateMobile({ country: e.target.value, local: mobile.local })
                }
              >
                {countries.map(({ country, name, code }) => (
                  <option key={country} value={country}>
                    {name} ({code})
                  </option>
                ))}
              </select>
              <span aria-hidden="true">
                {mobile.country}{" "}
                {countries.find((c) => c.country === mobile.country).code}
                <ChevronDown size={15} />
              </span>
            </span>
          </label>
          <label>
            Mobile Number
            <input
              required
              type="tel"
              autoComplete="tel-national"
              maxLength={40}
              value={mobile.local}
              placeholder={
                mobile.country === "PK" ? "300 1234567" : "Mobile number"
              }
              onChange={(e) =>
                updateMobile(mobileParts(e.target.value, mobile.country))
              }
            />
          </label>
        </div>
        {match ? (
          <div className="ag-alert" role="alert">
            {duplicate} <b>{match.name}</b>{" "}
            {match.removed ? (
              "Restore from the recycle bin."
            ) : (
              <button
                type="button"
                onClick={async () => {
                  close();
                  await book.refresh();
                  book.go(match.role, match.id);
                }}
              >
                Open profile
              </button>
            )}
          </div>
        ) : (
          error && <p className="ag-alert">{error}</p>
        )}
        <details>
          <summary>Optional details and opening balance</summary>
          <div className="ag-grid">
            {!id && (
              <>
                {field("openingBalance", "Opening balance", {
                  type: "number",
                  min: 0,
                  step: 0.01,
                })}
                {field("openingDate", "Opening date", {
                  type: "date",
                  max: today(),
                })}
              </>
            )}
            {field("dueDate", "Payment due date", { type: "date" })}
            {field("creditLimit", "Credit limit", {
              type: "number",
              min: 0,
              step: 0.01,
            })}
            {field("email", "Email", { type: "email" })}
            {field("business", "Business name")}
            {field("address", "Address")}
            {field("city", "City")}
            {field("cnic", "CNIC")}
            {field("otherPhone", "Additional contact")}
            {field("notes", "Notes")}
            <Photo
              small
              label="Profile photo"
              value={p.photo}
              onChange={(photo) => set({ ...p, photo })}
            />
          </div>
        </details>
        <button className="ag-primary" disabled={busy || !!match}>
          {busy ? "Saving…" : "Save " + label}
        </button>
      </form>
    </Modal>
  );
}
