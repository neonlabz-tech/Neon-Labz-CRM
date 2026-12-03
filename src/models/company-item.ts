import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** One person's share of a company task: they took it, finished it for review, or it was marked Done. */
const taker = new mongoose.Schema(
  {
    username: { type: String, required: true },
    takenAt: { type: Date, default: () => new Date() },
    status: { type: String, enum: ["taken", "completed", "done"], default: "taken" },
    completedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
  },
  { _id: false }
);

/**
 * Work for the whole company. It needs `members` people; each person takes it on their own, finishes it for review and is marked Done on their own
 * (2 points each). `group` is the name of the old company milestone a task came from, kept only as a label.
 */
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    /** How many people may take it. 0 means no limit: anyone can take it. */
    members: { type: Number, min: 0, max: 50, default: 1 },
    group: { type: String, default: "" },
    createdBy: { type: String, default: "" },
    takers: { type: [taker], default: [] },
    /** The id of the old company task this came from, so moving the old data over never makes a copy twice. */
    legacyId: { type: mongoose.Schema.Types.ObjectId, default: undefined },
  },
  { timestamps: true }
);
schema.index({ createdAt: -1 });
schema.index({ "takers.username": 1 });
schema.index({ legacyId: 1 }, { unique: true, sparse: true });

export type CompanyItemDoc = InferSchemaType<typeof schema>;
export const CompanyItem: Model<CompanyItemDoc> = (mongoose.models.CompanyItem as Model<CompanyItemDoc>) || mongoose.model<CompanyItemDoc>("CompanyItem", schema);
