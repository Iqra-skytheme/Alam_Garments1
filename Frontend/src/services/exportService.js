import { invoice } from "./invoice";
import Papa from "papaparse";
import { fmt, whatsapp } from "../utils/ledger";
import { toast } from "sonner";

export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function csv(data, name) {
  download(
    new Blob(["\ufeff", Papa.unparse(data, { escapeFormulae: true })], {
      type: "text/csv;charset=utf-8",
    }),
    name + ".csv",
  );
}
export function shareFile(blob, filename, phone, message) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] }))
    return navigator
      .share({ files: [file], title: filename, text: message })
      .catch((e) => {
        if (e.name !== "AbortError") toast.error(e.message);
      });
  download(blob, filename);
  toast.info("Attach the downloaded file in WhatsApp.");
  whatsapp(phone, message);
}
export const columns = [
  "Date",
  "Party",
  "Description",
  "Bill ref",
  "Gave",
  "Got",
  "Balance",
];
export const line = (t) => [
  t.date,
  t.party.name,
  t.description,
  t.ref,
  fmt(t.gave),
  fmt(t.got),
  fmt(t.running),
];
const heading = (r) => [
  r.brand,
  r.contact,
  r.title,
  r.party ? r.party.name + " | " + r.party.phone : "All " + r.role,
  r.period,
  "Generated " + r.generated,
];
const totals = (r) => [
  "Opening " + fmt(r.opening),
  "Total Gave " + fmt(r.gave),
  "Total Got " + fmt(r.got),
  "Closing " + fmt(r.closing),
];
export function exportCSV(r) {
  csv(
    [
      ...heading(r).map((s) => [s]),
      [r.currency, ...totals(r)],
      columns,
      ...r.rows.map(line),
    ],
    r.title,
  );
}
export async function exportDocument(m, action, phone) {
  const fileName = [m.brand, m.name, m.title, m.ref]
    .join(" ")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "-")
    .slice(0, 165);
  if (action === "xlsx") {
    const { invoiceExcel } = await import("./invoiceExcel");
    return download(await invoiceExcel(m), fileName + ".xlsx");
  }
  const { invoicePdf } = await import("./invoicePdf");
  const blob = invoicePdf(m);
  if (action === "share")
    return shareFile(
      blob,
      fileName + ".pdf",
      phone,
      [
        m.brand,
        m.title + " " + m.ref,
        m.name,
        m.period,
        ...m.totals.map(([label, n]) => [label, m.currency, fmt(n)].join(" ")),
      ].join("\n"),
    );
  download(blob, fileName + ".pdf");
}

export async function exportStatement(r, action) {
  if (action === "csv") return exportCSV(r);
  return exportDocument(invoice(r), action, r.party?.phone);
}
