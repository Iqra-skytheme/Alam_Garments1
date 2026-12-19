import { entryFields } from "./ledgerFields.js";
import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    ...entryFields,
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    supplierName: String,
    type: {
      type: String,
      enum: [
        "Opening Balance",
        "Purchase",
        "Payment",
        "Purchase Return",
        "Adjustment",
      ],
      required: true,
    },
    date: { type: String, required: true },
    reference: { type: String, required: true },
    description: { type: String, default: "" },
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    paymentMethod: { type: String, default: null },
    item: { type: String, default: null },
    quantity: { type: Number, default: null },
    purchasePrice: { type: Number, default: null },
    totalAmount: { type: Number, default: null },
    amountPaid: { type: Number, default: null },
    remainingAmount: { type: Number, default: null },
    paymentStatus: { type: String, default: null },
    notes: { type: String, default: "" },
  },
  { timestamps: true },
);
schema.index({ userId: 1, reference: 1 }, { unique: true });
schema.index(
  { userId: 1, submissionId: 1 },
  {
    unique: true,
    partialFilterExpression: { submissionId: { $type: "string" } },
  },
);
export default mongoose.model("SupplierTransaction", schema);
