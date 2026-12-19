import { useState } from "react";
import { ArrowUpRight, ArrowDownLeft, Camera, ImagePlus } from "lucide-react";
import { presets, range, fmt } from "../utils/ledger";
import { toast } from "sonner";

export function Period({ value, onChange }) {
  const { start, end, label } = value;
  function update(a, b) {
    onChange({ label: "Custom Date Range", start: a, end: b < a ? a : b });
  }
  return (
    <div className="ag-tools">
      <label>
        Period
        <select value={label} onChange={(e) => onChange(range(e.target.value))}>
          {presets.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Start Date
        <input
          type="date"
          value={start}
          onChange={(e) => {
            const a = e.target.value;
            if (a) update(a, end || a);
            else onChange(range());
          }}
        />
      </label>
      <label>
        End Date
        <input
          type="date"
          min={start}
          value={end}
          onChange={(e) => {
            const b = e.target.value;
            if (b) update(start || b, b);
            else onChange(range());
          }}
        />
      </label>
    </div>
  );
}
export function Stats({ items }) {
  return (
    <div className="ag-stats">
      {items.map(([label, val, style]) => (
        <div key={label}>
          <small>{label}</small>
          <strong className={style}>
            {typeof val === "number" ? fmt(val) : val}
          </strong>
        </div>
      ))}
    </div>
  );
}
export function Actions({ onClick }) {
  return (
    <div className="ag-pair">
      <button type="button" className="ag-red" onClick={() => onClick("Gave")}>
        <ArrowUpRight />
        YOU GAVE
      </button>
      <button type="button" className="ag-green" onClick={() => onClick("Got")}>
        <ArrowDownLeft />
        YOU GOT
      </button>
    </div>
  );
}
export function Photo({
  value,
  onChange,
  label = "Bill image",
  small = false,
  onBusy,
}) {
  const [busy, setBusy] = useState(false);
  async function upload(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    onBusy?.(true);
    try {
      if (!["image/jpeg", "image/webp", "image/png"].includes(file.type))
        throw Error();
      const img = await createImageBitmap(file);
      const scale = Math.min(
        1,
        (small ? 560 : 2000) / Math.max(img.width, img.height),
      );
      const c = document.createElement("canvas");
      c.width = img.width * scale;
      c.height = img.height * scale;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      img.close();
      const encoded = c.toDataURL("image/jpeg", 0.88);
      if (encoded.length > 2000000) throw Error();
      onChange(encoded);
    } catch {
      toast.error("Choose a smaller JPG, PNG or WebP image.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <div className="ag-upload">
      <small>{label} · optional</small>
      <div className="ag-row">
        {value && <img alt={label} src={value} />}
        <label className="ag-btn">
          <ImagePlus />
          {busy ? "Processing…" : value ? "Replace" : "Upload"}
          <input
            hidden
            disabled={busy}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={upload}
          />
        </label>
        {!small && (
          <label className="ag-btn">
            <Camera />
            Camera
            <input
              hidden
              type="file"
              capture="environment"
              accept="image/*"
              onChange={upload}
            />
          </label>
        )}
        {value && (
          <button type="button" onClick={() => onChange("")}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
export function Field({ data, set, name, label, type = "text", ...props }) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={data[name] ?? ""}
        onChange={(e) => set({ ...data, [name]: e.target.value })}
        {...props}
      />
    </label>
  );
}
