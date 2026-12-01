import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** When a person's score first reached 100 (and stayed there). It is removed when the score drops below 100, so the next time starts fresh. Only used to break a tie. */
const reach = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true },
    reachedAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: false }
);

export type ScoreReachDoc = InferSchemaType<typeof reach>;
export const ScoreReach: Model<ScoreReachDoc> = (mongoose.models.ScoreReach as Model<ScoreReachDoc>) || mongoose.model<ScoreReachDoc>("ScoreReach", reach);
