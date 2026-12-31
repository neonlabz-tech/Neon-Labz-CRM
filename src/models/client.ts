import mongoose, { type InferSchemaType, type Model } from "mongoose";

/**
 * Where a client stands. "expected": added before any payment, and a project can already start. "confirmed": the first payment came in
 * (every client saved before this field existed is confirmed). "cancelled": they did not go ahead, so no new project can start.
 */
const CLIENT_STAGES = ["expected", "confirmed", "cancelled"] as const;

/** A client: created when the first payment is approved, or earlier by the Super Admin as an expected client. */
const person = new mongoose.Schema({ name: String, title: String, email: String, phone: String }, { _id: false });

/** One part of the agreed price and when it is due. */
const installment = new mongoose.Schema({ label: { type: String, required: true }, amount: { type: Number, required: true, min: 0.01 }, dueDate: { type: String, required: true } }, { _id: false });

const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    service: { type: String, default: "" },
    workType: { type: String, enum: ["software", "marketing", "both"], default: "software" },
    logo: { type: String, default: "" },
    contactName: { type: String, default: "" },
    contactTitle: { type: String, default: "" },
    assignedPerson: { type: String, default: "" },
    notes: { type: String, default: "" },
    subContacts: { type: [person], default: [] },
    leadId: { type: String, required: true },
    salesOwner: { type: String, required: true },
    /** A client the Super Admin keeps for themselves (a manual sale that goes to "Own"): the PM and marketing never see it. */
    ownOnly: { type: Boolean, default: false },
    /** An existing client brought in by the Super Admin (an old project): its dates may be in the past. */
    guest: { type: Boolean, default: false },
    /** The Special Client (its id) this record was made from when the Super Admin sent it to the PM / MD. */
    specialId: { type: String, default: "" },
    stage: { type: String, enum: CLIENT_STAGES, default: "confirmed" },
    /** Added before the first payment. It stays true afterwards, because the work may have started on a past date. */
    early: { type: Boolean, default: false },
    /** The payment plan, in date order. What is paid is worked out from the real payments (lib/installments). */
    installments: { type: [installment], default: [] },
    /** Came from Sales and the Super Admin has not chosen yet who does the work: the PM and Marketing do not see the client. */
    held: { type: Boolean, default: false },
    approvedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
schema.index({ name: 1 });
schema.index({ createdAt: -1 });

export type ClientDoc = InferSchemaType<typeof schema>;
// While developing, the dev server keeps the model from before an edit; drop it so a changed schema (like ownOnly) takes effect without a restart.
if (process.env.NODE_ENV !== "production" && mongoose.models.Client) mongoose.deleteModel("Client");
export const Client: Model<ClientDoc> = (mongoose.models.Client as Model<ClientDoc>) || mongoose.model<ClientDoc>("Client", schema);
