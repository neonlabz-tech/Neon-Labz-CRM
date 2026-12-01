import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** A request to move a task's due date once it is less than 2 days away. Only the Super Admin decides it. */
const schema = new mongoose.Schema(
  {
    taskId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    projectCode: { type: String, default: "" },
    taskTitle: { type: String, default: "" },
    requestedBy: { type: String, required: true },
    assigneeCode: { type: String, default: "" },
    currentDue: { type: String, default: "" },
    newDue: { type: String, required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    decidedBy: { type: String, default: "" },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export type ExtensionDoc = InferSchemaType<typeof schema>;
export const Extension: Model<ExtensionDoc> = (mongoose.models.Extension as Model<ExtensionDoc>) || mongoose.model<ExtensionDoc>("Extension", schema);
