import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** One document of company-wide score settings. */
const setting = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "score" },
    /** YYYY-MM-DD. Nothing before this day is counted in anyone's score. Empty means everything counts. */
    startDate: { type: String, default: "" },
    /** HH:mm (Sri Lanka time) on that day. Work before this moment is left out. */
    startTime: { type: String, default: "00:00" },
    /** People picked by the Super Admin whose own score starts again from their own day and time (HH:mm, Sri Lanka time). Everyone else keeps the company start. */
    personalStarts: { type: [new mongoose.Schema({ username: { type: String, required: true }, date: { type: String, required: true }, time: { type: String, default: "00:00" } }, { _id: false })], default: [] },
  },
  { timestamps: true }
);

export type ScoreSettingDoc = InferSchemaType<typeof setting>;
if (mongoose.models.ScoreSetting && !mongoose.models.ScoreSetting.schema.path("personalStarts")) mongoose.deleteModel("ScoreSetting");
export const ScoreSetting: Model<ScoreSettingDoc> = (mongoose.models.ScoreSetting as Model<ScoreSettingDoc>) || mongoose.model<ScoreSettingDoc>("ScoreSetting", setting);
