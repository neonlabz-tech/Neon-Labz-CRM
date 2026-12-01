import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** Work for the whole company. Nobody is assigned to it: people take its tasks. Its status comes from its tasks. */
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    /** How many people the work needs; the tasks are how it is split between them. */
    people: { type: Number, min: 1, default: 1 },
    createdBy: { type: String, default: "" },
  },
  { timestamps: true }
);
schema.index({ createdAt: -1 });

export type CompanyMilestoneDoc = InferSchemaType<typeof schema>;
export const CompanyMilestone: Model<CompanyMilestoneDoc> = (mongoose.models.CompanyMilestone as Model<CompanyMilestoneDoc>) || mongoose.model<CompanyMilestoneDoc>("CompanyMilestone", schema);
