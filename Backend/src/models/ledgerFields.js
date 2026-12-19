import mongoose from "mongoose";
const oid = mongoose.Schema.Types.ObjectId;
// Existing customer and supplier IDs remain the party IDs. A second role uses the same document.
export const partyFields = {
  both: Boolean,
  archived: Boolean,
  removed: Boolean,
  photo: String,
  dueDate: String,
  notes: String,
  business: String,
  city: String,
  cnic: String,
  otherPhone: String,
  creditLimit: Number,
  activity: [{ at: Date, action: String }],
};
export const entryFields = {
  submissionId: { type: String, select: false },
  smsBatchId: { type: String, select: false },
  removed: Boolean,
  opening: Boolean,
  hasBill: Boolean,
  bill: { type: String, select: false },
  history: [{ at: Date, action: String, before: mongoose.Schema.Types.Mixed }],
};
const phone = new mongoose.Schema({
  userId: { type: oid, required: true },
  number: { type: String, required: true },
  partyId: { type: oid, required: true },
});
phone.index({ userId: 1, number: 1 }, { unique: true });
export const Phone = mongoose.model("PartyPhone", phone);
const card = new mongoose.Schema(
  {
    userId: { type: oid, required: true, index: true },
    name: String,
    owner: String,
    logo: String,
    photo: String,
    phone: String,
    whatsapp: String,
    address: String,
    email: String,
    website: String,
    description: String,
    template: Number,
    accent: String,
    base: String,
  },
  { timestamps: true },
);
export const Card = mongoose.model("BusinessCard", card);
