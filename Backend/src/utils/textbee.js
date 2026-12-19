// No client-supplied destination, message, balance or device is used.
const gateway = "https://api.textbee.dev/api/v1/gateway";
const objectId = /^[a-f0-9]{24}$/i;
const money = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 });
const unknown = {
  status: "unknown",
  message: "SMS status unknown. Check TextBee history before sending again.",
};
const failed = (message) => ({ status: "failed", message });

export function pakistanMobile(phone) {
  const compact = String(phone ?? "")
    .trim()
    .replace(/[\s().-]/g, "");
  // Also accept older directory entries stored as +92 followed by the local 03 prefix.
  const match = /^(?:(?:\+92|0092|92)0?|0)?(3\d{9})$/.exec(compact);
  return match ? "+92" + match[1] : null;
}

function config() {
  const key = process.env.TEXTBEE_API_KEY?.trim();
  const deviceId = process.env.TEXTBEE_DEVICE_ID?.trim();
  if (!key || !objectId.test(deviceId)) return null;
  return {
    deviceId,
    headers: { "x-api-key": key, "Content-Type": "application/json" },
  };
}

export function transactionMessage({
  customer,
  supplier,
  transaction: t,
  updatedBalance,
}) {
  if (!t || t.opening) return null;
  const direction = customer
    ? { Udhaar: "Gave", Jama: "Got" }[t.type]
    : { Payment: "Gave", Adjustment: "Got" }[t.type];
  if (!direction) return null;
  const gave = direction === "Gave";
  const amount = customer ? t.amount : gave ? t.credit : t.debit;
  const party = customer || supplier;
  const name = party.name.replace(/\s+/g, " ").trim();
  const change = customer
    ? gave
      ? "credit to you"
      : "payment from you"
    : gave
      ? "payment to you"
      : "credit from you";
  const balance =
    updatedBalance === 0
      ? "Settled"
      : updatedBalance > 0 === !!customer
        ? "You owe us"
        : "We owe you";
  return [
    "Alam Garments | " + t.date,
    name + " (" + (customer ? "Customer" : "Supplier") + ")",
    direction + " PKR " + money.format(amount) + " - " + change,
    "Balance: PKR " +
      money.format(Math.abs(updatedBalance)) +
      " (" +
      balance +
      ")",
  ].join("\n");
}

// Only the successful create handler calls this, after the database commit.
// Never retry an ambiguous response or let a gateway error fail the ledger request.
export async function notifyTransaction(result, entries, sendSms) {
  try {
    const message = transactionMessage(result);
    if (!message || sendSms === false) return { status: "skipped" };
    const recipient = pakistanMobile(
      (result.customer || result.supplier).phone,
    );
    if (!recipient)
      return failed(
        "SMS not sent. Check the registered Pakistani mobile number.",
      );
    const settings = config();
    if (!settings)
      return failed(
        "SMS not sent. Configure the TextBee API key and device ID on the server.",
      );
    const { transaction: t } = result;
    const res = await fetch(gateway + "/send-sms", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(7000),
      headers: {
        ...settings.headers,
        "Idempotency-Key": "alam-" + String(t._id),
      },
      body: JSON.stringify({
        deviceId: settings.deviceId,
        recipients: [recipient],
        message,
      }),
    });
    if (!res.ok) {
      if ([401, 403, 404].includes(res.status))
        return failed(
          "SMS rejected. Check the TextBee key and registered device.",
        );
      if (res.status === 429)
        return failed("SMS not sent. TextBee's sending limit was reached.");
      if (res.status === 400)
        return failed("SMS rejected. Check the device and account in TextBee.");
      return unknown;
    }
    const { data } = await res.json();
    if (data?.success === false)
      return failed("TextBee rejected the SMS. Check the device and account.");
    if (
      data?.success !== true ||
      !objectId.test(data.smsBatchId) ||
      data.recipientCount !== 1
    )
      return unknown;
    const queued = {
      status: "queued",
      message: "SMS queued by TextBee. Awaiting phone confirmation.",
    };
    // Keep the provider reference private. A tracking failure must not cause another send.
    try {
      const saved = await entries.updateOne(
        { _id: t._id, userId: t.userId },
        { $set: { smsBatchId: data.smsBatchId } },
        { timestamps: false },
      );
      if (saved.matchedCount) return queued;
    } catch {
      /* The gateway has already accepted this message. */
    }
    return {
      ...queued,
      message: "SMS queued. Check TextBee history for the result.",
      tracking: false,
    };
  } catch {
    return unknown;
  }
}

export async function smsStatus(batchId) {
  const settings = config();
  if (!settings || !objectId.test(batchId)) return unknown;
  try {
    const res = await fetch(
      gateway + "/devices/" + settings.deviceId + "/sms-batch/" + batchId,
      {
        headers: settings.headers,
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok) return unknown;
    const batch = (await res.json())?.data?.batch;
    if (batch?._id !== batchId || batch.recipientCount !== 1) return unknown;
    if (batch.failureCount === 1 || batch.cancelledCount === 1)
      return failed("SMS failed. Check the Android phone and TextBee history.");
    if (batch.deliveredCount === 1)
      return {
        status: "delivered",
        message: "SMS delivery confirmed by the carrier.",
      };
    if (batch.sentCount === 1)
      return {
        status: "sent",
        message: "SMS sent by the Android phone. Delivery unconfirmed.",
      };
    if (batch.pendingCount === 1 || batch.dispatchedCount === 1)
      return { status: "queued" };
    return unknown;
  } catch {
    return unknown;
  }
}
