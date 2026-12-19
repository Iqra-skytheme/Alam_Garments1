import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { pakistanMobile } from "../src/utils/textbee.js";

export async function checkSms({ get, post, put, del, base }) {
  for (const n of [
    "03001234567",
    "3001234567",
    "+923001234567",
    "923001234567",
    "0300-1234567",
    "0300 1234567",
    "00923001234567",
    "+92 0300-1234567",
  ]) {
    assert.equal(pakistanMobile(n), "+923001234567");
  }
  for (const n of [
    "+12015550123",
    "02112345678",
    "0300123456",
    "030012345678",
    "+923001234567x",
    "03001234567,03111111111",
    "+3001234567",
    "",
    "abc",
    null,
  ]) {
    assert.equal(pakistanMobile(n), null);
  }
  const realFetch = globalThis.fetch;
  const attempts = [];
  const day = "2024-05-17";
  const submission = () => randomBytes(16).toString("hex");
  // No external calls or fabricated successes. Only exercise rejected requests and transport failures.
  const batchId = randomBytes(12).toString("hex");
  const checks = [];
  let rejection = 401;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(base + "/")) return realFetch(url, options);
    if (!options.method || options.method === "GET") {
      checks.push(url);
      return Response.json({
        data: { batch: { _id: batchId, recipientCount: 1, failureCount: 1 } },
      });
    }
    const txId = options.headers["Idempotency-Key"].slice(5);
    const committed =
      (await mongoose.model("CustomerTransaction").findById(txId)) ||
      (await mongoose.model("SupplierTransaction").findById(txId));
    attempts.push({ url, options, committed, body: JSON.parse(options.body) });
    if (rejection === "timeout")
      throw new DOMException("Timed out", "TimeoutError");
    return new Response("rejected", { status: rejection });
  };
  try {
    const invalid = await post("/customers", {
      name: "Landline",
      phone: "+441234567890",
    });
    const customer = await post("/customers", {
      name: "North Store",
      phone: "0321 000-0001",
    });
    const supplier = await post("/suppliers", {
      name: "South Mill",
      phone: "923210000002",
    });
    const a = "/customers/" + customer._id + "/transactions";
    const b = "/suppliers/" + supplier._id + "/transactions";
    const missing = await post(a, { type: "Gave", amount: 10 });
    assert.equal(missing.updatedBalance, 10);
    assert.equal(missing.sms.status, "failed");
    assert.match(missing.sms.message, /Configure/);
    process.env.TEXTBEE_API_KEY = "private-dummy-key-for-failure-only";
    process.env.TEXTBEE_DEVICE_ID = randomBytes(12).toString("hex");
    const bad = await post("/customers/" + invalid._id + "/transactions", {
      type: "Got",
      amount: 12,
    });
    assert.match(bad.sms.message, /Pakistani/);
    const skipped = await post(a, { type: "Got", amount: 10, sendSms: false });
    assert.equal(skipped.sms.status, "skipped");
    assert.equal(skipped.updatedBalance, 0);
    await post(a, { type: "Gave", amount: 0 }, 400);
    await post(b, { type: "Opening Balance", amount: 4, date: "2024-01-01" });
    assert.equal(attempts.length, 0);
    for (const [path, kind, amount, expected, phrase, due] of [
      [a, "Gave", 120.25, 120.25, "credit to you", "You owe us"],
      [a, "Got", 30, 90.25, "payment from you", "You owe us"],
      [b, "Got", 60, 64, "credit from you", "We owe you"],
      [b, "Gave", 70, -6, "payment to you", "You owe us"],
      [a, "Got", 90.25, 0, "payment from you", "Settled"],
    ]) {
      const body = {
        type: kind,
        date: day,
        amount,
        submissionId: submission(),
        phone: "+923211234567",
        name: "Wrong",
        updatedBalance: 9999,
        message: "Wrong",
        deviceId: "Wrong",
      };
      const count = attempts.length;
      const result = await post(path, body);
      assert.equal(attempts.length, count + 1);
      const sent = attempts.at(-1);
      assert.equal(String(sent.committed?._id), result.transaction._id);
      assert.equal(sent.url, "https://api.textbee.dev/api/v1/gateway/send-sms");
      assert.equal(sent.options.method, "POST");
      assert.equal(
        sent.options.headers["x-api-key"],
        process.env.TEXTBEE_API_KEY,
      );
      assert.equal(
        sent.options.headers["Idempotency-Key"],
        "alam-" + result.transaction._id,
      );
      assert.equal(sent.body.deviceId, process.env.TEXTBEE_DEVICE_ID);
      assert.deepEqual(sent.body.recipients, [
        path === a ? "+923210000001" : "+923210000002",
      ]);
      for (const part of [
        "Alam Garments",
        day,
        path === a ? customer.name : supplier.name,
        kind + " PKR " + amount,
        phrase,
        "Balance: PKR " + Math.abs(expected),
        due,
      ])
        assert(sent.body.message.includes(part), part);
      assert(!sent.body.message.includes("Wrong"));
      assert(!JSON.stringify(result).includes(process.env.TEXTBEE_API_KEY));
      assert(!JSON.stringify(result).includes(process.env.TEXTBEE_DEVICE_ID));
      assert.equal(result.updatedBalance, expected);
      assert.equal(result.sms.status, "failed");
      await post(path, body, 409);
      assert.equal(attempts.length, count + 1);
      await get(path + "/" + result.transaction._id + "/sms-status", 404);
    }
    const before = attempts.length;
    const repeat = {
      type: "Gave",
      amount: 50,
      submissionId: submission(),
      sendSms: true,
    };
    rejection = 429;
    const results = await Promise.all([post(a, repeat, 0), post(a, repeat, 0)]);
    const first = results.find((x) => x.transaction);
    assert.equal(results.filter((x) => x.transaction).length, 1);
    assert.match(first.sms.message, /limit/);
    assert.equal(attempts.length, before + 1);
    const row = a + "/" + first.transaction._id;
    await put(row, { amount: 51, sendSms: true });
    await del(row);
    await post(row + "/restore", {});
    assert.equal(attempts.length, before + 1);
    rejection = "timeout";
    const uncertain = await post(a, { type: "Got", amount: 1 });
    assert.equal(uncertain.sms.status, "unknown");
    assert.equal(uncertain.updatedBalance, 50);
    const persisted = (await get("/customers")).find(
      (p) => p._id === customer._id,
    );
    assert.equal(persisted.balance, 50);
    assert.equal(attempts.length, before + 2);
    // Exercise only the failure path of the local status reader using a private test batch reference.
    await mongoose
      .model("CustomerTransaction")
      .updateOne(
        { _id: first.transaction._id },
        { $set: { smsBatchId: batchId } },
      );
    const status = await get(row + "/sms-status");
    assert.equal(status.status, "failed");
    assert.equal(
      checks[0],
      "https://api.textbee.dev/api/v1/gateway/devices/" +
        process.env.TEXTBEE_DEVICE_ID +
        "/sms-batch/" +
        batchId,
    );
    assert(!JSON.stringify(await get(a)).includes(batchId));
    assert(!JSON.stringify(await get(a)).includes(repeat.submissionId));
    await get(
      "/customers/" +
        invalid._id +
        "/transactions/" +
        first.transaction._id +
        "/sms-status",
      404,
    );
    assert.equal(checks.length, 1);
    console.log(
      "PASS SMS request contents and committed IDs for both roles, opt-out, mobile validation, API rejection, timeout, replay and concurrent duplicates. No live SMS sent.",
    );
  } finally {
    globalThis.fetch = realFetch;
    process.env.TEXTBEE_API_KEY = "";
    process.env.TEXTBEE_DEVICE_ID = "";
  }
}
