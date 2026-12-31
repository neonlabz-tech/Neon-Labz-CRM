import mongoose, { type InferSchemaType, type Model } from "mongoose";

// In development the model can outlive a change to its fields; drop the old one so the new field is saved.
if (process.env.NODE_ENV !== "production" && mongoose.models.WorkTypeSetting && !mongoose.models.WorkTypeSetting.schema.path("marketing")) mongoose.deleteModel("WorkTypeSetting");

/** One document: whose tasks are shown by type, and the types. The Super Admin edits it on the dashboard. */
const setting = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "work-types" },
    people: { type: [String], default: [] },
    types: { type: [new mongoose.Schema({ name: { type: String, required: true, trim: true }, words: { type: String, trim: true, default: "" } }, { _id: false })], default: [] },
    /** The Marketing head's types. Not set until the Super Admin saves them, so the list in lib/work-types.ts is used. */
    marketing: { type: [new mongoose.Schema({ id: { type: String, default: "" }, name: { type: String, required: true, trim: true }, words: { type: String, trim: true, default: "" } }, { _id: false, id: false })], default: undefined },
  },
  { timestamps: true }
);

export type WorkTypeSettingDoc = InferSchemaType<typeof setting>;
export const WorkTypeSetting: Model<WorkTypeSettingDoc> = (mongoose.models.WorkTypeSetting as Model<WorkTypeSettingDoc>) || mongoose.model<WorkTypeSettingDoc>("WorkTypeSetting", setting);
