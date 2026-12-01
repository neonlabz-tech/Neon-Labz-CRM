import mongoose, { type InferSchemaType, type Model } from "mongoose";

// In development the model can outlive a change to its fields; drop the old one so the new fields are saved.
if (mongoose.models.CompanyTask && !mongoose.models.CompanyTask.schema.path("milestoneId")) mongoose.deleteModel("CompanyTask");

/** One task inside a company milestone. One person takes it; the person's own manager (or the Super Admin) reviews it. */
const schema = new mongoose.Schema(
  {
    milestoneId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    /** Empty until someone takes it. */
    assignee: { type: String, default: "", index: true },
    takenAt: { type: Date, default: null },
    /** The same steps as a project task: not-started, in-progress, completed (ready for review), done. */
    status: { type: String, enum: ["not-started", "in-progress", "completed", "done"], default: "not-started", index: true },
    completedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
    createdBy: { type: String, default: "" },
  },
  { timestamps: true }
);
schema.index({ milestoneId: 1, createdAt: 1 });

export type CompanyTaskDoc = InferSchemaType<typeof schema>;
export const CompanyTask: Model<CompanyTaskDoc> = (mongoose.models.CompanyTask as Model<CompanyTaskDoc>) || mongoose.model<CompanyTaskDoc>("CompanyTask", schema);
