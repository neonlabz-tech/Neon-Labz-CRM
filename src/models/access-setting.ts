import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** One document of company-wide sign-in settings. */
const setting = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "access" },
    /** true (the default): staff sign in only on working days between 8:00 AM and 5:30 PM. false: no such limit. The Super Admin turns it on the dashboard. */
    staffHours: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type AccessSettingDoc = InferSchemaType<typeof setting>;
export const AccessSetting: Model<AccessSettingDoc> = (mongoose.models.AccessSetting as Model<AccessSettingDoc>) || mongoose.model<AccessSettingDoc>("AccessSetting", setting);
