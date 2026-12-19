import { brand, roleName, today, balance, round } from "../utils/ledger";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const currencyFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const money = (value) => currencyFormat.format(value);
const date = (s) =>
  /^\d{4}-\d\d-\d\d/.test(s) ? dateFormat.format(new Date(s.slice(0, 10))) : s;
const join = (...values) => values.filter(Boolean).join("   |   ");
export const emptyText = "No transactions in this date range.";

// A reproducible export reference, independent of the original bill numbers.
function reference(type, role, source) {
  let hash = 2166136261;
  for (const c of JSON.stringify(source))
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return [
    type[0] + role[0].toUpperCase(),
    (hash >>> 0).toString(16).toUpperCase().padStart(8, "0"),
  ].join("-");
}

function business(shop, generated, period) {
  const logo = [shop.logo, shop.avatar].find((v) =>
    /^data:image\/(png|jpeg|webp);base64,/.test(v),
  );
  return {
    logo,
    brand,
    contacts: [
      join(shop.phone, shop.email),
      join(
        shop.location,
        shop.website,
        shop.taxNumber && "NTN " + shop.taxNumber,
      ),
    ].filter(Boolean),
    currency: shop.currency || "Rs.",
    issued: date(generated),
    period: period.split(" to ").map(date).join(" to "),
  };
}

export function invoice(r) {
  const { party, role, rows, closing } = r;
  const supplier = role === "suppliers";
  const receipt = r.title.endsWith(" receipt");
  const title = receipt ? "RECEIPT" : party ? "INVOICE" : "SUMMARY";
  const ref = reference(title, role, [
    party?._id,
    r.period,
    r.opening,
    rows.map((t) => [t._id, t.date, t.ref, t.gave, t.got]),
  ]);
  const due = supplier ? "Payable to supplier" : "Due from customer";
  const credit = supplier ? "Supplier advance" : "Customer credit";
  return {
    ...business(r.shop, r.generated, r.period),
    supplier,
    title,
    ref,
    label: !party
      ? "Accounts"
      : supplier
        ? "Supplier"
        : receipt
          ? "Customer"
          : "Bill to",
    name: party?.name || "All " + role,
    details: party
      ? [
          join(party.business, party.phone, party.email),
          [party.address, party.city].filter(Boolean).join(", "),
        ].filter(Boolean)
      : [],
    columns: [
      "Date",
      ...(party
        ? ["Description", "Bill ref", "Method"]
        : [roleName(role), "Description", "Bill ref"]),
      "Gave",
      "Got",
      "Balance",
    ],
    rows: rows.map((t) => [
      t.date,
      ...(party
        ? [t.description, t.ref, t.paymentMethod]
        : [t.party.name, t.description, t.ref]),
      t.gave,
      t.got,
      t.running,
    ]),
    totals: [
      ["Opening balance", r.opening],
      ["Total Gave", r.gave],
      ["Total Got", r.got],
      [
        !party
          ? "Net balance"
          : closing === 0
            ? "Settled"
            : closing < 0
              ? credit
              : due,
        closing,
      ],
    ],
    note: supplier
      ? "Positive balances are payable to suppliers. Negative balances are advances."
      : "Positive balances are due from customers. Negative balances are customer credit.",
  };
}

export function directory(shop, role, parties, filter) {
  const supplier = role === "suppliers";
  const rows = parties.map((p, i) => [
    String(i + 1),
    p.name,
    p.phone,
    p.city,
    p.lastTransactionDate,
    p.dueDate,
    balance(p, role),
  ]);
  const total = (sign) =>
    round(rows.reduce((sum, row) => sum + Math.max(0, row[6] * sign), 0));
  const positive = total(1),
    credit = total(-1);
  return {
    ...business(shop, today(), filter),
    directory: true,
    supplier,
    title: "DIRECTORY",
    ref: reference("DIRECTORY", role, rows),
    label: "Accounts",
    name: roleName(role) + "s",
    details: [parties.length + " listed"],
    columns: [
      "No.",
      roleName(role),
      "Mobile",
      "City",
      "Last entry",
      "Due date",
      "Balance",
    ],
    rows,
    totals: [
      [supplier ? "Payable" : "Receivable", positive],
      ["Credit", credit],
      ["Net balance", round(positive - credit)],
    ],
    note: "Balances reflect the selected accounts. Credit is deducted from the net balance.",
  };
}

export function displayRow(model, row) {
  return row.map((v, i) => {
    if (typeof v === "number") return money(v);
    if (!v) return "–";
    return (model.directory ? [4, 5].includes(i) : i === 0) ? date(v) : v;
  });
}
