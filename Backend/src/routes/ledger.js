import express from "express";
import { notifyTransaction, smsStatus } from "../utils/textbee.js";
import mongoose from "mongoose";
import { auth } from "../middleware/auth.js";
import Customer from "../models/Customer.js";
import Supplier from "../models/Supplier.js";
import CustomerTransaction from "../models/CustomerTransaction.js";
import SupplierTransaction from "../models/SupplierTransaction.js";
import Payment from "../models/Payment.js";
import Purchase from "../models/Purchase.js";
import PurchaseReturn from "../models/PurchaseReturn.js";
import Inventory from "../models/Inventory.js";
import ShopSettings from "../models/ShopSettings.js";
import { Card, Phone } from "../models/ledgerFields.js";
import { numberKey, today } from "../utils/normalize.js";
import { atomic, persist } from "../utils/atomic.js";

const r = express.Router();
const duplicate =
  "This mobile number is already registered with an existing customer or supplier.";
function fail(message, publicStatus = 400, existing) {
  throw Object.assign(new Error(message), { publicStatus, existing });
}
const validId = (id) =>
  mongoose.isObjectIdOrHexString(id) || fail("Record not found.", 404);
const text = (s, max = 240) => {
  if (s == null) return "";
  if (typeof s !== "string" || s.length > max)
    fail("Invalid text or field too long.");
  return s.trim();
};
const money = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
function amount(v, zero = false) {
  if (
    !["number", "string"].includes(typeof v) ||
    !/^\d{1,12}(\.\d{1,2})?$/.test(String(v)) ||
    (!zero && !Number(v))
  )
    fail("Enter a valid amount with up to two decimals.");
  return Number(v);
}
function day(d) {
  if (
    typeof d !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(d) ||
    !Number.isFinite(Date.parse(d)) ||
    new Date(d).toISOString().slice(0, 10) !== d
  )
    fail("Invalid calendar date.");
  return d;
}
function image(value) {
  if (!value) return "";
  if (typeof value !== "string" || value.length > 2000000)
    fail("Image must be under 1.5 MB.");
  const match =
    /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail("Use a JPG, PNG or WebP image.");
  const bytes = Buffer.from(match[2], "base64");
  if (
    bytes.length < 32 ||
    !bytes
      .toString("hex", 0, 8)
      .startsWith(
        { png: "89504e470d0a1a0a", jpeg: "ffd8ff", webp: "52494646" }[match[1]],
      ) ||
    (match[1] === "webp" && bytes.toString("ascii", 8, 12) !== "WEBP")
  )
    fail("Invalid image content.");
  return value;
}
const types = {
  customers: {
    model: Customer,
    entries: CustomerTransaction,
    id: "customerId",
    label: "Customer",
    ref: "billNumber",
    other: Supplier,
  },
  suppliers: {
    model: Supplier,
    entries: SupplierTransaction,
    id: "supplierId",
    label: "Supplier",
    ref: "reference",
    other: Customer,
  },
};
const scope = (userId) => ({ userId });
async function getParty(userId, type, id) {
  validId(id);
  const filter = { userId, _id: id };
  const party =
    (await type.model.findOne(filter)) ||
    (await type.other.findOne({ ...filter, both: true }));
  if (!party) fail("Party not found.", 404);
  return party;
}
function opening(t) {
  return !!(
    t.opening ||
    t.type === "Opening Balance" ||
    (t.billNumber?.startsWith("OB-") &&
      /^Opening Previous Udhaa?r Balance$/i.test(t.description))
  );
}
function summarize(p, tx, supplier) {
  let gave = 0,
    got = 0,
    purchases = 0,
    paid = 0;
  for (const t of tx) {
    if (supplier) {
      got += t.debit || 0;
      gave += t.credit || 0;
      if (t.type === "Purchase") purchases += t.debit || 0;
      if (t.type === "Purchase Return") purchases -= t.credit || 0;
      else paid += t.credit || 0;
    } else if (t.type === "Udhaar") gave += t.amount;
    else got += t.amount;
  }
  const balance = money(supplier ? got - gave : gave - got);
  return {
    ...p,
    lastTransactionDate: tx.at(-1)?.date || "",
    totalGave: money(gave),
    totalGot: money(got),
    ...(supplier
      ? {
          currentBalance: balance,
          totalPurchases: money(purchases),
          totalPaid: money(paid),
          status: p.archived ? "Inactive" : "Active",
        }
      : {
          balance,
          totalUdhaar: money(gave),
          totalJama: money(got),
          status: balance === 0 ? "Clear" : "Active",
        }),
  };
}
async function snapshot(userId) {
  const filter = scope(userId);
  const settings = await ShopSettings.findOne(filter).lean();
  const result = {
    shopInfo: settings,
    inventory: await Inventory.find(filter).sort({ name: 1 }).lean(),
    bin: [],
    duplicates: [],
  };
  const seen = new Map();
  for (const [role, type] of Object.entries(types)) {
    const supplier = role === "suppliers";
    const parties = [
      ...(await type.model.find(filter).lean()),
      ...(await type.other.find({ ...filter, both: true }).lean()),
    ];
    const entries = await type.entries
      .find(filter)
      .sort({ date: 1, createdAt: 1, _id: 1 })
      .lean();
    const map = new Map();
    const active = [];
    const rows = [];
    for (const t of entries) {
      const key = String(t[type.id]);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    for (const p of parties) {
      const id = String(p._id);
      const num = numberKey(p.phone);
      if (num && seen.has(num) && seen.get(num).id !== id)
        result.duplicates.push([seen.get(num), { id, name: p.name, role }]);
      if (num) seen.set(num, { id, name: p.name, role });
      p.archived = p.archived ?? p.status === "Inactive";
      if (p.removed) {
        result.bin.push({
          _id: p._id,
          name: p.name,
          phone: p.phone,
          role,
          both: p.both,
        });
        continue;
      }
      const all = map.get(id) || [];
      const tx = all.filter((t) => !t.removed);
      for (const t of all) {
        t.opening = opening(t);
        t[supplier ? "supplierName" : "customerName"] = p.name;
        if (t.removed)
          result.bin.push({
            _id: t._id,
            partyId: id,
            role,
            name: p.name,
            reference: t[type.ref],
            history: t.history,
          });
      }
      active.push(summarize(p, tx, supplier));
      rows.push(...tx);
    }
    result[role] = active;
    result[supplier ? "supplierTransactions" : "transactions"] = rows.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt - a.createdAt ||
        String(b._id).localeCompare(String(a._id)),
    );
  }
  return result;
}
async function findNumber(userId, number, except) {
  for (const [role, { model }] of Object.entries(types)) {
    const rows = await model.find({ userId }, "phone name removed").lean();
    const p = rows.find(
      (x) => String(x._id) !== String(except) && numberKey(x.phone) === number,
    );
    if (p) return { id: p._id, name: p.name, role, removed: p.removed };
  }
}
export async function reserveExisting() {
  await Promise.all([
    Phone.createIndexes(),
    CustomerTransaction.init(),
    SupplierTransaction.init(),
  ]);
  for (const model of [Customer, Supplier]) {
    for await (const p of model.find({}, "phone userId").lean().cursor()) {
      const number = numberKey(p.phone);
      if (!number) continue;
      const claim = await Phone.findOneAndUpdate(
        { userId: p.userId, number },
        { $setOnInsert: { partyId: p._id } },
        { upsert: true, new: true },
      );
      if (!claim.partyId.equals(p._id))
        console.warn(
          "Duplicate mobile needs review for party IDs",
          claim.partyId,
          p._id,
        );
    }
  }
}
async function saveParty(userId, type, id, b, undo) {
  const p = id ? await getParty(userId, type, id) : new type.model({ userId });
  const old = numberKey(p.phone);
  const name = text(b.name ?? p.name, 120),
    phone = text(b.phone ?? p.phone, 40),
    number = numberKey(phone);
  if (!name || !number)
    fail("Full name and a valid mobile number are required.");
  if (!id || old !== number) {
    const existing = await findNumber(userId, number, p._id);
    if (existing) fail(duplicate, 409, existing);
    await persist(new Phone({ userId, number, partyId: p._id }), undo);
  }
  p.name = name;
  p.phone = phone;
  for (const f of [
    "email",
    "address",
    "notes",
    "city",
    "cnic",
    "business",
    "otherPhone",
  ])
    if (b[f] !== undefined) p[f] = text(b[f], 1000);
  if (b.photo !== undefined) p.photo = image(b.photo);
  if (b.creditLimit !== undefined)
    p.creditLimit = amount(b.creditLimit || 0, true);
  if (b.dueDate !== undefined) p.dueDate = b.dueDate ? day(b.dueDate) : "";
  if (b.both === true) p.both = true;
  if (typeof b.archived === "boolean") p.archived = b.archived;
  if (typeof b.removed === "boolean") p.removed = b.removed;
  if (p instanceof Supplier) p.status = p.archived ? "Inactive" : "Active";
  const action = !id
    ? "Created"
    : b.both
      ? "Added second role"
      : b.removed
        ? "Moved to bin"
        : b.removed === false
          ? "Restored"
          : b.archived
            ? "Archived"
            : b.archived === false
              ? "Reactivated"
              : "Updated profile";
  p.activity.push({ at: new Date(), action });
  await persist(p, undo);
  if (!id && amount(b.openingBalance || 0, true)) {
    const created = await record(
      userId,
      type,
      p._id,
      null,
      {
        type: "Opening Balance",
        amount: b.openingBalance,
        date: b.openingDate || today(),
      },
      undo,
    );
    return created[type === types.suppliers ? "supplier" : "customer"];
  }
  if (id && old && old !== number) {
    const oldClaim = await Phone.findOneAndDelete({
      userId,
      number: old,
      partyId: p._id,
    });
    if (oldClaim) undo(() => Phone.create(oldClaim.toObject()));
  }
  return p;
}
async function stock(userId, t, direction, undo) {
  if (!t.item || !["Purchase", "Purchase Return"].includes(t.type)) return;
  const key = { userId, name: t.item };
  const v = (await Inventory.findOne(key)) || new Inventory(key);
  const sign = direction * (t.type === "Purchase" ? 1 : -1);
  v.quantity = money(v.quantity + sign * t.quantity);
  v.totalCost = money(v.totalCost + sign * (t.debit || t.credit));
  if (v.quantity < 0 || v.totalCost < 0)
    fail("This change would make stock or cost negative.");
  v.averageCost = v.quantity ? v.totalCost / v.quantity : 0;
  await persist(v, undo);
}
async function syncRelated(userId, type, t, old, undo) {
  const key = { userId, transactionId: t._id };
  if (
    old &&
    !old.removed &&
    !t.removed &&
    old.type === t.type &&
    old.item === t.item &&
    ["Purchase", "Purchase Return"].includes(t.type)
  ) {
    await stock(
      userId,
      {
        type: t.type,
        item: t.item,
        quantity: t.quantity - old.quantity,
        debit: (t.debit || 0) - (old.debit || 0),
        credit: (t.credit || 0) - (old.credit || 0),
      },
      1,
      undo,
    );
  } else {
    if (old && !old.removed) await stock(userId, old, -1, undo);
    if (!t.removed) await stock(userId, t, 1, undo);
  }
  const payment = t.type === "Jama" || t.type === "Payment";
  const target = payment
    ? Payment
    : t.type === "Purchase"
      ? Purchase
      : t.type === "Purchase Return"
        ? PurchaseReturn
        : null;
  for (const model of [Payment, Purchase, PurchaseReturn]) {
    const doc = await model.findOne(key);
    if (model === target && !t.removed) {
      const copy = doc || new model(key);
      Object.assign(copy, { date: t.date, reference: t[type.ref] });
      if (payment)
        Object.assign(copy, {
          partyId: t[type.id],
          partyType: type.label,
          amount: t.amount || t.credit,
          method: t.paymentMethod,
        });
      else
        Object.assign(copy, {
          supplierId: t.supplierId,
          item: t.item,
          quantity: t.quantity,
          purchasePrice: t.purchasePrice,
          totalAmount: t.debit,
          amountPaid: t.credit,
          remainingAmount: t.remainingAmount,
          amount: t.credit,
          notes: t.notes,
        });
      await persist(copy, undo);
    } else if (doc) {
      await doc.deleteOne();
      undo(() => model.create(doc.toObject()));
    }
  }
}

async function record(userId, type, id, entryId, b, undo, action) {
  const p = await getParty(userId, type, id);
  if (p.removed || p.archived) fail("Restore this party first.");
  const supplier = type === types.suppliers;
  const key = { userId, [type.id]: p._id };
  const before = await type.entries
    .find({ ...key, removed: { $ne: true } })
    .lean();
  const balanceKey = supplier ? "currentBalance" : "balance";
  const previousBalance = summarize({}, before, supplier)[balanceKey];
  if (entryId) validId(entryId);
  const t = entryId
    ? await type.entries.findOne({ ...key, _id: entryId }).select("+bill")
    : new type.entries(key);
  if (!t) fail("Transaction not found.", 404);
  // Reusing a form submission cannot create another entry, even across API processes.
  if (!entryId && b.submissionId !== undefined) {
    if (
      typeof b.submissionId !== "string" ||
      !/^[0-9a-f]{32}$/i.test(b.submissionId)
    )
      fail("Invalid transaction submission ID.");
    t.submissionId = b.submissionId.toLowerCase();
  }
  const old = entryId ? t.toObject() : null;
  if (old) {
    delete old.bill;
    delete old.history;
  }
  const at = new Date();
  if (action === "delete" || action === "restore") {
    if (Boolean(t.removed) === (action === "delete"))
      fail("This entry already changed.", 409);
    t.removed = action === "delete";
  } else {
    if (t.removed) fail("Restore this transaction first.");
    const kind = b.type || t.type;
    const ob = kind === "Opening Balance" || (!b.type && old && opening(old));
    if (ob && before.some((x) => opening(x) && !t._id.equals(x._id)))
      fail("Edit the existing opening balance instead.");
    t.opening = ob;
    t.date = day(b.date ?? t.date ?? today());
    t[type.ref] =
      text(b[type.ref] ?? b.reference ?? t[type.ref], 80) ||
      (ob ? "OB-" : "AG-") + String(t._id).slice(-12).toUpperCase();
    t.description =
      text(b.description ?? t.description, 1000) ||
      (ob ? "Opening balance" : "");
    t.paymentMethod = text(b.paymentMethod ?? t.paymentMethod, 60) || "Cash";
    if (b.bill !== undefined) {
      t.bill = image(b.bill);
      t.hasBill = !!t.bill;
    }
    if (!supplier) {
      if (!["Udhaar", "Gave", "Got", "Jama", "Opening Balance"].includes(kind))
        fail("Invalid transaction type.");
      t.customerName = p.name;
      t.type = ob || ["Udhaar", "Gave"].includes(kind) ? "Udhaar" : "Jama";
      t.amount = amount(b.amount ?? t.amount);
    } else {
      if (
        ![
          "Purchase",
          "Payment",
          "Purchase Return",
          "Adjustment",
          "Gave",
          "Got",
          "Opening Balance",
        ].includes(kind)
      )
        fail("Invalid transaction type.");
      t.supplierName = p.name;
      t.notes = text(b.notes ?? t.notes, 1000);
      t.type =
        kind === "Gave" ? "Payment" : kind === "Got" ? "Adjustment" : kind;
      if (["Purchase", "Purchase Return"].includes(kind)) {
        t.item = text(b.item ?? t.item, 180);
        if (!t.item) fail("Item required.");
        t.quantity = amount(b.quantity ?? t.quantity);
        if (kind === "Purchase") {
          t.purchasePrice = amount(b.purchasePrice ?? t.purchasePrice);
          t.debit = t.totalAmount = amount(money(t.quantity * t.purchasePrice));
          t.credit = t.amountPaid = amount(
            b.amountPaid ?? t.amountPaid ?? 0,
            true,
          );
          if (t.credit > t.debit) fail("Paid amount exceeds purchase.");
          t.remainingAmount = money(t.debit - t.credit);
          t.paymentStatus = !t.remainingAmount
            ? "Paid"
            : t.credit
              ? "Partially Paid"
              : "Unpaid";
        } else {
          t.debit = 0;
          t.credit = amount(b.amount ?? t.credit);
        }
      } else {
        const n = amount(b.amount ?? (t.debit || t.credit));
        const gave =
          t.type === "Payment" || (kind === "Adjustment" && old?.credit > 0);
        t.credit = gave ? n : 0;
        t.debit = gave ? 0 : n;
        t.amountPaid = t.credit;
        t.item =
          t.quantity =
          t.purchasePrice =
          t.totalAmount =
          t.remainingAmount =
          t.paymentStatus =
            null;
      }
    }
  }
  if (action === "restore" && opening(t) && before.some(opening))
    fail("Another opening balance exists.");
  const remaining = before.filter((x) => !t._id.equals(x._id));
  if (
    !t.removed &&
    t.type === "Purchase Return" &&
    t.credit > summarize({}, remaining, true).currentBalance
  )
    fail("Purchase return exceeds outstanding balance.");
  if (
    action === "settle" &&
    t.credit > summarize({}, remaining, true).currentBalance
  )
    fail("Payment exceeds outstanding balance.");
  t.history.push({
    at,
    action: action || (!old ? "Created" : "Edited"),
    before: old,
  });
  await persist(t, undo);
  await syncRelated(userId, type, t, old, undo);
  const tx = await type.entries
    .find({ ...key, removed: { $ne: true } })
    .sort({ date: 1, createdAt: 1 })
    .lean();
  const summary = summarize(p.toObject(), tx, supplier);
  if (p instanceof type.model) {
    const fields = supplier
      ? ["totalPurchases", "totalPaid", "currentBalance"]
      : [
          "balance",
          "totalUdhaar",
          "totalJama",
          "lastTransactionDate",
          "status",
        ];
    for (const f of fields) p[f] = summary[f];
    if (supplier) p.openingBalance = tx.find(opening)?.debit || 0;
    await persist(p, undo);
  }
  const transaction = t.toObject();
  delete transaction.bill;
  delete transaction.submissionId;
  return {
    transaction,
    [supplier ? "supplier" : "customer"]: summary,
    previousBalance,
    updatedBalance: summary[balanceKey],
  };
}
r.get(["/bootstrap", "/dashboard", "/reports"], auth, async (req, res) => {
  const data = await snapshot(req.user._id);
  if (req.query.id !== undefined) {
    const { role, id } = req.query;
    if (
      !["customers", "suppliers"].includes(role) ||
      !data[role].some((p) => String(p._id) === id)
    )
      fail("Party not found.", 404);
    const entries =
      role === "customers" ? "transactions" : "supplierTransactions";
    return res.json({
      shopInfo: data.shopInfo,
      [role]: data[role].filter((p) => String(p._id) === id),
      [entries]: data[entries].filter((t) => String(t[types[role].id]) === id),
    });
  }
  res.json(data);
});
for (const [role, type] of Object.entries(types)) {
  const root = "/" + role;
  const base = root + "/:id";
  const list = base + "/transactions";
  const row = list + "/:entry";
  r.get(root, auth, async (req, res) =>
    res.json((await snapshot(req.user._id))[role]),
  );
  r.get(list, auth, async (req, res) => {
    const userId = req.user._id,
      p = await getParty(userId, type, req.params.id);
    res.json(
      await type.entries
        .find({ userId, [type.id]: p._id, removed: { $ne: true } })
        .sort({ date: 1, createdAt: 1 }),
    );
  });
  r.get(row + "/bill", auth, async (req, res) => {
    const userId = req.user._id,
      { id, entry } = req.params;
    validId(entry);
    const p = await getParty(userId, type, id);
    const t = await type.entries
      .findOne({ _id: entry, userId, [type.id]: p._id, removed: { $ne: true } })
      .select("+bill");
    if (!t?.bill || p.removed) fail("Bill not found.", 404);
    res.set("Cache-Control", "private, no-store").json({ bill: t.bill });
  });

  r.get(row + "/sms-status", auth, async (req, res) => {
    const { id, entry } = req.params;
    validId(id);
    validId(entry);
    const tx = await type.entries
      .findOne({
        _id: entry,
        userId: req.user._id,
        [type.id]: id,
        removed: { $ne: true },
      })
      .select("_id +smsBatchId")
      .lean();
    if (!tx?.smsBatchId) fail("SMS tracking unavailable.", 404);
    res.set("Cache-Control", "no-store").json(await smsStatus(tx.smsBatchId));
  });
  function write(method, path, task, notify = false) {
    r[method](path, auth, async (req, res) => {
      const userId = req.user._id,
        b = req.body || {};
      try {
        const data = await atomic(userId, (undo) =>
          task(userId, req.params, b, undo),
        );
        // Outside atomic(): MongoDB may re-run its transaction callback.
        if (notify)
          data.sms = await notifyTransaction(data, type.entries, b.sendSms);
        res.status(method === "post" ? 201 : 200).json(data);
      } catch (e) {
        if (e.code === 11000 && e.keyPattern?.submissionId)
          fail(
            "This entry was already recorded. Refresh the ledger before adding another.",
            409,
          );
        if (e.code === 11000 && e.keyPattern?.number)
          fail(duplicate, 409, await findNumber(userId, numberKey(b.phone)));
        if (e.code === 11000) fail("Reference already used.", 409);
        throw e;
      }
    });
  }
  write("post", root, (u, _, b, x) => saveParty(u, type, null, b, x));
  write("put", base, (u, { id }, b, x) => saveParty(u, type, id, b, x));
  write("patch", base + "/status", (u, { id }, b, x) =>
    saveParty(u, type, id, { archived: b.status === "Inactive" }, x),
  );
  write("delete", base, (u, { id }, _, x) =>
    saveParty(u, type, id, { removed: true }, x),
  );
  write(
    "post",
    list,
    (u, { id }, b, x) => record(u, type, id, null, b, x),
    true,
  );
  write("put", row, (u, { id, entry }, b, x) =>
    record(u, type, id, entry, b, x),
  );
  write("delete", row, (u, { id, entry }, _, x) =>
    record(u, type, id, entry, {}, x, "delete"),
  );
  write("post", row + "/restore", (u, { id, entry }, _, x) =>
    record(u, type, id, entry, {}, x, "restore"),
  );
  if (role === "suppliers")
    for (const [path, kind] of Object.entries({
      purchases: "Purchase",
      payments: "Payment",
      returns: "Purchase Return",
    })) {
      write(
        "post",
        base + "/" + path,
        (u, { id }, b, x) =>
          record(
            u,
            type,
            id,
            null,
            { ...b, type: kind },
            x,
            path === "payments" ? "settle" : undefined,
          ),
        path === "payments",
      );
    }
}
r.get("/inventory", auth, async (req, res) =>
  res.json(await Inventory.find({ userId: req.user._id }).sort({ name: 1 })),
);
r.get("/cards", auth, async (req, res) =>
  res.json(await Card.find({ userId: req.user._id }).sort({ updatedAt: -1 })),
);
r.post("/cards", auth, async (req, res) => {
  const userId = req.user._id,
    b = req.body || {};
  const c = b._id
    ? await Card.findOne({ userId, _id: b._id })
    : new Card({ userId });
  if (!c) fail("Card not found.", 404);
  for (const key of [
    "name",
    "owner",
    "phone",
    "whatsapp",
    "address",
    "email",
    "website",
    "description",
  ])
    c[key] = text(b[key], 200);
  if (
    !c.name ||
    !Number.isInteger(b.template) ||
    b.template < 0 ||
    b.template >= 10
  )
    fail("Invalid business card.");
  for (const key of ["base", "accent"]) {
    if (!/^#[\da-f]{6}$/i.test(b[key])) fail("Invalid color.");
    c[key] = b[key];
  }
  c.template = b.template;
  c.logo = image(b.logo);
  c.photo = image(b.photo);
  res.json(await c.save());
});
export default r;
