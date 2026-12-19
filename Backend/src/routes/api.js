import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { auth } from "../middleware/auth.js";
import User from "../models/User.js";
import ShopSettings from "../models/ShopSettings.js";
import ledger from "./ledger.js";
import { sendTransactionEmail, emailIsConfigured } from "../utils/mail.js";
const r = express.Router();

const userId = (req) => req.user._id;
const fail = (res, msg, code = 400) => res.status(code).json({ message: msg });

r.post("/auth/login", async (req, res) => {
  const { identifier, pin } = req.body || {};
  if (!identifier || !pin) return fail(res, "Phone/email and PIN are required");
  const norm = String(identifier).replace(/\s+/g, "").toLowerCase();
  const users = await User.find();
  const u = users.find(
    (x) =>
      x.phone.replace(/\s+/g, "").toLowerCase() === norm || x.email === norm,
  );
  if (!u || !(await bcrypt.compare(String(pin), u.pinHash)))
    return fail(res, "Invalid mobile number or security PIN.", 401);
  u.lastLogin = new Date();
  await u.save();
  const token = jwt.sign({ id: u._id, role: u.role }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  const s = await ShopSettings.findOne({ userId: u._id });
  res.json({
    success: true,
    token,
    user: {
      id: u._id,
      ownerName: u.ownerName,
      shopName: u.shopName,
      phone: u.phone,
      role: u.role,
    },
    shopInfo: s,
  });
});
r.get("/auth/me", auth, async (req, res) => {
  const s = await ShopSettings.findOne({ userId: userId(req) });
  res.json({
    user: {
      id: req.user._id,
      ownerName: req.user.ownerName,
      shopName: req.user.shopName,
      phone: req.user.phone,
      email: req.user.email,
      role: req.user.role,
    },
    shopInfo: s,
  });
});
r.put("/auth/profile", auth, async (req, res) => {
  const { owner, name, phone, email, ...rest } = req.body || {};
  const u = req.user;
  if (owner !== undefined) u.ownerName = owner;
  if (name !== undefined) u.shopName = name;
  if (phone !== undefined) u.phone = phone;
  if (email !== undefined) u.email = email;
  await u.save();
  let s = await ShopSettings.findOne({ userId: u._id });
  if (!s) s = new ShopSettings({ userId: u._id });
  Object.assign(s, settings(rest), {
    owner: u.ownerName,
    name: u.shopName,
    phone: u.phone,
    email: u.email,
  });
  await s.save();
  res.json({ shopInfo: s });
});
r.put("/auth/pin", auth, async (req, res) => {
  const { currentPin, newPin } = req.body || {};
  if (!currentPin || !newPin || String(newPin).length < 4)
    return fail(res, "PIN must be at least 4 characters");
  if (!(await bcrypt.compare(String(currentPin), req.user.pinHash)))
    return fail(res, "Current security PIN is incorrect.", 401);
  req.user.pinHash = await bcrypt.hash(String(newPin), 12);
  await req.user.save();
  res.json({ success: true, message: "Security PIN updated successfully" });
});

r.use(ledger);
function settings(body) {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key]) =>
        ShopSettings.schema.path(key) &&
        !["_id", "userId", "__v", "createdAt", "updatedAt"].includes(key),
    ),
  );
}
r.post("/notifications/transaction-email", auth, async (req, res) => {
  const {
    toEmail,
    toName,
    recipientType = "Customer",
    transactionType = "Transaction",
    amount,
    date,
    description,
    previousBalance,
    currentBalance,
    billNumber,
    html,
    shopEmail,
  } = req.body || {};

  const cleanEmail = String(toEmail || "").trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return fail(res, "A valid recipient email address is required.");
  }
  if (!html || typeof html !== "string") {
    return fail(res, "Email content is required.");
  }
  if (!emailIsConfigured()) {
    return res.status(503).json({
      success: false,
      reason: "email_not_configured",
      message: "SMTP email is not configured on the server.",
    });
  }

  try {
    const subject = `${recipientType} transaction — ${transactionType} — ${billNumber || "Alam Garments"}`;
    const result = await sendTransactionEmail({
      toEmail: cleanEmail,
      toName,
      html,
      subject,
      replyTo: shopEmail,
    });

    return res.json({
      success: true,
      message: `Notification email sent to ${cleanEmail}`,
      messageId: result.messageId,
      transaction: {
        amount,
        date,
        description,
        previousBalance,
        currentBalance,
        billNumber,
      },
    });
  } catch (error) {
    console.error("SMTP transaction email error:", error);
    return res.status(502).json({
      success: false,
      reason: "send_failed",
      message: error?.message || "Could not send transaction email.",
    });
  }
});

r.get("/settings", auth, async (req, res) => {
  let s = await ShopSettings.findOne({ userId: userId(req) });
  res.json(s);
});
r.put("/settings", auth, async (req, res) => {
  let s = await ShopSettings.findOne({ userId: userId(req) });
  if (!s) s = new ShopSettings({ userId: userId(req) });
  Object.assign(s, settings(req.body));
  s.userId = userId(req);
  await s.save();
  res.json(s);
});
export default r;
