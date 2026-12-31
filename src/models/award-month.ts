import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** The Employee of the Month of one finished month. Saved once and then kept, so later changes to tasks never move it; only the Super Admin can change it. */
const award = new mongoose.Schema(
  {
    /** YYYY-MM */
    month: { type: String, required: true, unique: true },
    /** Empty when the Super Admin chose nobody. */
    username: { type: String, default: "", index: true },
    name: { type: String, default: "" },
    /** The Super Admin who changed it, or empty when the ranking decided. */
    changedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

export type AwardMonthDoc = InferSchemaType<typeof award>;
export const AwardMonth: Model<AwardMonthDoc> = (mongoose.models.AwardMonth as Model<AwardMonthDoc>) || mongoose.model<AwardMonthDoc>("AwardMonth", award);
