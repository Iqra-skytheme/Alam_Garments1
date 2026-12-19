import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiDelete } from "../services/api";
import { roleName, urlOf } from "../utils/ledger";
import Modal from "./Modal";

export default function DeleteParty({
  book,
  role,
  party,
  inDirectory = false,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const label = "Delete " + roleName(role);

  async function remove() {
    if (saving) return;
    setSaving(true);
    try {
      await apiDelete(urlOf(role, party._id));
      setOpen(false);
      await book.refresh();
      if (!inDirectory) book.navigate(role);
      toast.success(party.name + " moved to the recycle bin");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="ag-delete"
        disabled={disabled || saving}
        onClick={() => setOpen(true)}
        aria-label={inDirectory ? label + " " + party.name : label}
      >
        <Trash2 aria-hidden="true" />
        {inDirectory ? "Delete" : label}
      </button>
      {open && (
        <Modal
          isOpen
          title={label + "?"}
          onClose={() => !saving && setOpen(false)}
          maxWidth="440px"
        >
          <div className="ag ag-stack">
            <p>
              Move <strong>{party.name}</strong> ({party.phone}) to the recycle
              bin?
            </p>
            {party.both && (
              <p className="ag-alert">
                This removes the party from both Customers and Suppliers.
              </p>
            )}
            <p>
              Transactions and bills will be kept. You can restore this{" "}
              {roleName(role).toLowerCase()} from the recycle bin.
            </p>
            <div className="ag-row">
              <button
                type="button"
                autoFocus
                disabled={saving}
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ag-red"
                disabled={saving}
                onClick={remove}
              >
                <Trash2 aria-hidden="true" />
                {saving ? "Deleting…" : label}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
