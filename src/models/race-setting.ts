import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** One document: the levels of the contribution race on Company milestones, and the day it starts counting. */
const setting = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "race" },
    /** YYYY-MM-DD, or empty to count everything. */
    start: { type: String, default: "" },
    levels: { type: [new mongoose.Schema({ name: { type: String, required: true, trim: true }, need: { type: Number, required: true, min: 1 } }, { _id: false })], default: [] },
  },
  { timestamps: true }
);

export type RaceSettingDoc = InferSchemaType<typeof setting>;
export const RaceSetting: Model<RaceSettingDoc> = (mongoose.models.RaceSetting as Model<RaceSettingDoc>) || mongoose.model<RaceSettingDoc>("RaceSetting", setting);
