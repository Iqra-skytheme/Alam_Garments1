import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { statement, range } from "../../Frontend/src/utils/ledger.js";
// Never route QA entries to a real Android phone, even if the developer has configured one.
process.env.TEXTBEE_API_KEY = "";
process.env.TEXTBEE_DEVICE_ID = "";
const database = "alam_qa_" + randomBytes(6).toString("hex");
process.env.MONGODB_DIRECT_URI = "mongodb://127.0.0.1:27017/" + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.VERCEL = "1";
process.env.CLIENT_ORIGIN = "http://localhost:5173,http://localhost:5174";
const { app, initializeApplication } = await import("../src/server.js");
await initializeApplication();
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = "http://127.0.0.1:" + server.address().port + "/api";
let token;
async function request(
  path,
  body,
  method = body ? "POST" : "GET",
  expected = 200,
) {
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (expected)
    assert.equal(
      res.status,
      expected,
      path + " " + res.status + " " + (data.message || ""),
    );
  return data;
}
const post = (p, b, status = 201) => request(p, b, "POST", status);
const put = (p, b, status) => request(p, b, "PUT", status);
const del = (p) => request(p, undefined, "DELETE");
const get = (p, status) => request(p, undefined, "GET", status);
const day = "2024-01-05";
const bill =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRlwAAAAASUVORK5CYII=";
try {
  await get("/bootstrap", 401);
  token = (
    await post(
      "/auth/login",
      { identifier: "+92 0300-1234567", pin: "1234" },
      200,
    )
  ).token;
  const c = await post("/customers", {
    name: "Zara Textiles",
    phone: "0300-1234567",
  });
  const s = await post("/suppliers", {
    name: "Indigo Mill",
    phone: "03111112222",
  });
  const a = "/customers/" + c._id,
    b = "/suppliers/" + s._id;
  for (const phone of [
    "03001234567",
    "+923001234567",
    "923001234567",
    "0300-1234567",
    "0300 1234567",
  ]) {
    for (const role of ["/customers", "/suppliers"]) {
      const result = await post(role, { name: "Duplicate", phone }, 409);
      assert.equal(result.existing.name, c.name);
    }
  }
  await post("/suppliers", { name: "Other", phone: "+923111112222" }, 409);
  await put(b, { phone: c.phone }, 409);
  const race = await Promise.all(
    ["/customers", "/suppliers"].map((p) =>
      post(p, { name: "Double role", phone: "03339999888" }, 0),
    ),
  );
  assert.equal(race.filter((x) => x._id).length, 1);
  const dual = race.find((x) => x._id);
  await put((race[0]._id ? "/customers/" : "/suppliers/") + dual._id, {
    both: true,
  });
  let snap = await get("/bootstrap");
  for (const role of ["customers", "suppliers"])
    assert(snap[role].some((p) => p._id === dual._id));
  console.log(
    "PASS login, name/phone only, 5 formats, both roles, edits and simultaneous duplicates",
  );
  for (const [path, role, id] of [
    [a, "customers", c._id],
    [b, "suppliers", s._id],
  ]) {
    const route = path + "/transactions";
    const up = role === "customers" ? "Gave" : "Got";
    const down = up === "Gave" ? "Got" : "Gave";
    await post(route, {
      type: up,
      amount: 100,
      date: "2023-12-25",
      description: "Previous",
    });
    const tx = (
      await post(route, {
        type: up,
        amount: 70,
        bill,
        date: day,
        description: "Silk",
        reference: "B-70",
      })
    ).transaction;
    const item = route + "/" + tx._id;
    assert(!tx.bill && tx.hasBill);
    assert.equal((await get(item + "/bill")).bill, bill);
    await post(route, {
      type: down,
      amount: 20,
      bill,
      date: day,
      description: "Partial",
      reference: "B-20",
    });
    await post(route, {
      type: up,
      amount: 10,
      date: "2025-01-02",
      description: "Later",
    });
    await post(route, { type: up, amount: 10, date: "2025-02-31" }, 400);
    await post(
      route,
      { type: up, amount: 10, bill: "data:text/html;base64,123" },
      400,
    );
    const data = await get("/reports?role=" + role + "&id=" + id);
    const report = statement(data, role, id, range("Today", day));
    assert.deepEqual(
      [
        report.opening,
        report.gave,
        report.got,
        report.closing,
        report.rows.length,
      ],
      [100, up === "Gave" ? 70 : 20, up === "Gave" ? 20 : 70, 150, 2],
    );
    const empty = statement(data, role, id, range("Today", "2024-03-01"));
    assert.deepEqual(
      [empty.opening, empty.closing, empty.rows.length],
      [150, 150, 0],
    );
    assert.throws(() => statement(data, role, "invalid", range()));
    await get("/reports?role=" + role + "&id=invalid", 404);
    await get(route + "/aaaaaaaaaaaaaaaaaaaaaaaa/bill", 404);
    assert.equal(
      (await put(item, { amount: 80, bill: "" })).updatedBalance,
      170,
    );
    assert.equal((await del(item)).updatedBalance, 90);
    await get(item + "/bill", 404);
    assert.equal((await post(item + "/restore", {})).updatedBalance, 170);
    await put(item, { bill, amount: 70 });
    await put(path, { dueDate: "2024-01-15" });
    console.log(
      "PASS",
      role,
      "optional image, edit, delete, restore, audit, single-day, empty and invalid reports",
    );
  }
  await get(
    b + "/transactions/" + (await get(a + "/transactions"))[1]._id + "/bill",
    404,
  );
  const purchase = (
    await post(b + "/purchases", {
      item: "Linen",
      quantity: 2,
      purchasePrice: 25,
      amountPaid: 10,
      date: "2025-02-01",
    })
  ).transaction;
  assert.equal((await get("/inventory"))[0].quantity, 2);
  await put(b + "/transactions/" + purchase._id, { quantity: 3 });
  assert.equal((await get("/inventory"))[0].quantity, 3);
  await del(b + "/transactions/" + purchase._id);
  assert.equal((await get("/inventory"))[0].quantity, 0);
  await post(b + "/payments", { amount: 1000 }, 400);
  await del(a);
  assert(!(await get("/customers")).some((p) => p._id === c._id));
  await put(a, { removed: false });
  assert.equal((await get(a + "/transactions")).length, 4);
  console.log("PASS stock, purchase edits, payment limit, bin, restore");

  const ownerToken = token;
  const Users = mongoose.model("User");
  const second = await Users.create({
    phone: "Other owner",
    pinHash: (await Users.findOne({ role: "owner" })).pinHash,
    ownerName: "Test",
    shopName: "Test",
    role: "owner",
  });
  token = (
    await post("/auth/login", { identifier: second.phone, pin: "1234" }, 200)
  ).token;
  await get("/reports?role=customers&id=" + c._id, 404);
  await put(a, { name: "no access" }, 404);
  await post(a + "/transactions", { type: "Got", amount: 10 }, 404);
  const another = await post("/customers", {
    phone: c.phone,
    name: "Second business",
    openingBalance: 120,
    openingDate: "2020-06-15",
  });
  assert.equal(another.balance, 120);
  const own = await get("/bootstrap");
  assert.equal(own.customers.length, 1);
  const ob = statement(own, "customers", another._id, range());
  assert.deepEqual([ob.opening, ob.closing, ob.gave], [120, 120, 0]);
  const card = await post(
    "/cards",
    { name: "Other", base: "#ffffff", accent: "#000000", template: 0 },
    200,
  );
  token = ownerToken;
  await get("/customers/" + another._id + "/transactions", 404);
  await post("/cards", card, 404);
  const otherBill = (await get(a + "/transactions")).find((x) => x.hasBill);
  token = (
    await post("/auth/login", { identifier: second.phone, pin: "1234" }, 200)
  ).token;
  await get(a + "/transactions/" + otherBill._id + "/bill", 404);
  token = ownerToken;
  assert.deepEqual(range("Last Month", "2024-03-11"), {
    label: "Last Month",
    start: "2024-02-01",
    end: "2024-02-29",
  });
  assert.equal(range("This Week", "2024-01-07").start, "2024-01-01");
  assert.equal(range("Yesterday", "2024-01-01").start, "2023-12-31");
  assert.throws(() =>
    statement(own, "customers", another._id, {
      start: "2024-03-02",
      end: "2024-01-01",
    }),
  );
  await put(b, { archived: true });
  await post(b + "/transactions", { type: "Got", amount: 1 }, 400);
  await put(b, { archived: false });
  await post(
    a + "/transactions",
    { type: "Got", amount: 20, billNumber: "B-70" },
    409,
  );
  assert.equal((await get(a + "/transactions")).length, 4);
  console.log(
    "PASS business isolation, opening balances, archives, date boundaries, duplicate references",
  );
  if (process.argv.includes("--browser")) {
    const { browserTest } = await import("../../Frontend/test/ui.mjs");
    await browserTest(base);
  }
  const { checkSms } = await import("./textbee.mjs");
  await checkSms({ get, post, put, del, base });
} finally {
  server.close();
  if (mongoose.connection.name === database)
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
