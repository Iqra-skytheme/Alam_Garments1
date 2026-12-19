export const brand = "Alam Garments";
export const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Karachi" });
export const fmt = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const round = (n) => Math.round(n * 100) / 100;
export const presets = [
  "All Time",
  "Today",
  "Yesterday",
  "This Week",
  "This Month",
  "Last Month",
  "Custom Date Range",
];
export function range(label = "All Time", now = today()) {
  const d = new Date(now + "T00:00Z");
  const shift = (offset) =>
    new Date(d.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const first = now.slice(0, 8) + "01";
  const last = new Date(Date.parse(first) - 86400000)
    .toISOString()
    .slice(0, 10);
  const [start, end] = {
    "All Time": ["", ""],
    Yesterday: [shift(-1), shift(-1)],
    "This Week": [shift(-((d.getUTCDay() + 6) % 7)), now],
    "This Month": [first, now],
    "Last Month": [last.slice(0, 8) + "01", last],
  }[label] || [now, now];
  return { label, start, end };
}
export const rangeText = ({ start, end }) =>
  !start ? "All Time" : start === end ? start : start + " to " + end;
export const duplicate =
  "This mobile number is already registered with an existing customer or supplier.";
export const numberKey = (s) =>
  String(s || "")
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^(?:92)?0?(3\d{9})$/, "92$1");
export const whatsapp = (phone, message) =>
  window.open(
    "https://wa.me/" +
      numberKey(phone) +
      "?text=" +
      encodeURIComponent(message),
    "_blank",
    "noopener,noreferrer",
  );
export const roleName = (role) =>
  role === "customers" ? "Customer" : "Supplier";
export const urlOf = (role, id) => "/" + role + "/" + id;
export const balance = (p, role) =>
  Number(role === "customers" ? p.balance : p.currentBalance) || 0;
export function partyMatch(p, q) {
  const term = q.trim().toLowerCase();
  return (
    [p.name, p.phone, p.business, p.email].some((v) =>
      v?.toLowerCase().includes(term),
    ) ||
    (/\d/.test(term) && numberKey(p.phone).includes(numberKey(term))) ||
    (/^03\d*$/.test(term) &&
      numberKey(p.phone).startsWith("92" + term.slice(1)))
  );
}
export function entries(data, role, id) {
  const sup = role === "suppliers";
  const raw = sup ? data.supplierTransactions : data.transactions;
  const map = new Map(data[role].map((p) => [p._id, p]));
  return raw
    .flatMap((t) => {
      const pid = sup ? t.supplierId : t.customerId,
        party = map.get(pid);
      if (!party || (id && pid !== id)) return [];
      const gave =
        Number(sup ? t.credit : t.type === "Udhaar" ? t.amount : 0) || 0;
      const got = Number(sup ? t.debit : t.type === "Jama" ? t.amount : 0) || 0;
      const kind = t.opening
        ? "Opening Balance"
        : sup && ["Purchase", "Purchase Return"].includes(t.type)
          ? t.type
          : gave
            ? "Gave"
            : "Got";
      return [
        {
          ...t,
          rawDescription: t.description,
          kind,
          party,
          role,
          pid,
          ref: t.billNumber || t.reference,
          gave,
          got,
          description:
            [t.item, t.description !== t.item ? t.description : "", t.notes]
              .filter(Boolean)
              .join(" · ")
              .replace(/\budhaa?r\b/gi, "Gave")
              .replace(/\bjama\b/gi, "Got") || kind,
          delta: sup ? got - gave : gave - got,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(!!b.opening) - Number(!!a.opening) ||
        String(a.createdAt).localeCompare(String(b.createdAt)) ||
        a._id.localeCompare(b._id),
    );
}
export function statement(data, role, id, period, receipt, history = false) {
  const party = data[role]?.find((p) => p._id === id);
  if (id && !party) throw Error("This party is no longer registered.");
  const { start, end } = period;
  if ((start || end) && (!start || !end || end < start))
    throw Error("Choose a valid start and end date.");
  let opening = 0,
    gave = 0,
    got = 0,
    closing = 0;
  const rows = [];
  const list = entries(data, role, id);
  // An opening entry on day one is brought forward. Later openings remain dated ledger movements.
  const effectiveStart = start || list[0]?.date;
  for (const t of list) {
    if (end && t.date > end) break;
    if (receipt && rows.length) break;
    closing = round(closing + t.delta);
    if (
      receipt
        ? t._id !== receipt
        : (start && t.date < start) ||
          (!history && t.opening && effectiveStart === t.date)
    ) {
      opening = round(opening + t.delta);
      continue;
    }
    gave = round(gave + t.gave);
    got = round(got + t.got);
    rows.push({ ...t, running: closing });
  }
  if (receipt && !rows.length) throw Error("Receipt not found.");
  const shop = data.shopInfo || {};
  return {
    brand,
    party,
    role,
    rows,
    opening,
    closing,
    gave,
    got,
    shop,
    period: rangeText(period),
    generated: today(),
    currency: shop.currency || "Rs.",
    title: roleName(role) + (receipt ? " receipt" : " statement"),
    contact: [shop.phone, shop.email, shop.location]
      .filter(Boolean)
      .join(" | "),
  };
}
