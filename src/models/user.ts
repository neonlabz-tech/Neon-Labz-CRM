import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { ROLES } from "@/lib/permissions";

const schema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, uppercase: true, trim: true },
    role: { type: String, enum: ROLES, required: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    /** The current password, encrypted, so the Super Admin can view it after confirming their own password. */
    passwordVault: { type: String, select: false, default: "" },
    mustChangePassword: { type: Boolean, default: true },
    passwordUpdatedAt: { type: Date, default: null },
    active: { type: Boolean, default: true, index: true },
    fullName: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    /** Set by the Super Admin (People & logins): this employee also plans milestones and tasks like a team lead. */
    teamLead: { type: Boolean, default: false },
    /** Which part of a project a team lead plans: software (Tech) or marketing. */
    leadDepartment: { type: String, enum: ["software", "marketing"], default: "software" },
    /** The custom role (AccessRole id) given to this employee by the Super Admin, or empty. */
    accessRole: { type: String, default: "" },
  },
  { timestamps: true }
);
schema.index({ createdAt: -1 });
schema.index({ role: 1, email: 1 });

// A model that was loaded before a field or a role existed is replaced while developing.
if (process.env.NODE_ENV !== "production" && mongoose.models.User && (!mongoose.models.User.schema.path("accessRole") || !(mongoose.models.User.schema.path("role") as unknown as { enumValues: string[] }).enumValues.includes("saleshead"))) mongoose.deleteModel("User");

export type UserDoc = InferSchemaType<typeof schema>;
export const User: Model<UserDoc> = (mongoose.models.User as Model<UserDoc>) || mongoose.model<UserDoc>("User", schema);
