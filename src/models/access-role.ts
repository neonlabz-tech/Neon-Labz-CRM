import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** A custom role made by the Super Admin: a name and the pages it can open. Given to an employee in People & logins. */
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    pages: { type: [String], default: [] },
  },
  { timestamps: true }
);

export type AccessRoleDoc = InferSchemaType<typeof schema>;
export const AccessRole: Model<AccessRoleDoc> = (mongoose.models.AccessRole as Model<AccessRoleDoc>) || mongoose.model<AccessRoleDoc>("AccessRole", schema);
