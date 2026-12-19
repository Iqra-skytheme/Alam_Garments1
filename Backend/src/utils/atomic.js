import mongoose from "mongoose";
mongoose.set("transactionAsyncLocalStorage", true);
const queues = new Map();
let transactional;
// Replica sets use MongoDB transactions. For single-node development serialize writes
// per owner and undo completed steps on ordinary errors. Never use this fallback for clusters.
export async function atomic(owner, work) {
  const key = String(owner);
  const pending = (queues.get(key) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      if (transactional === undefined) {
        const info = await mongoose.connection.db.admin().command({ hello: 1 });
        transactional = Boolean(info.setName || info.msg === "isdbgrid");
      }
      if (transactional)
        return mongoose.connection.transaction(() => work(() => {}));
      const undo = [];
      try {
        return await work((fn) => undo.push(fn));
      } catch (err) {
        for (const fn of undo.reverse())
          await fn().catch((e) => console.error("Rollback failed", e.message));
        throw err;
      }
    });
  queues.set(key, pending);
  try {
    return await pending;
  } finally {
    if (queues.get(key) === pending) queues.delete(key);
  }
}
export async function persist(doc, undo) {
  const model = doc.constructor;
  const old = doc.isNew
    ? null
    : await model
        .findById(doc._id)
        .select("+bill +submissionId +smsBatchId")
        .lean();
  await doc.save();
  undo(() =>
    old
      ? model.collection.replaceOne({ _id: doc._id }, old)
      : model.deleteOne({ _id: doc._id }),
  );
  return doc;
}
