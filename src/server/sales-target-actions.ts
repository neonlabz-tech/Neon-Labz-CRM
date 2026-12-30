"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { headRateSchema, salesSettingsSchema, staffTargetSchema, targetDatesSchema } from "@/schemas/sales-target";
import { SalesSetting, SalesTarget } from "@/models/sales-target";
import { User } from "@/models/user";
import type { ActionState } from "@/types";

export async function saveStaffTargetAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("sales.targets");
  const parsed = staffTargetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { username, ...data } = parsed.data;
  await connectDb();
  if (!(await User.exists({ username, role: "sales", active: true }))) return fail("That salesperson was not found.");
  await SalesTarget.updateOne({ username }, { $set: data }, { upsert: true });
  await writeAudit(admin.username, "sales.target.saved", { username });
  revalidatePath("/sales-team");
  revalidatePath("/dashboard");
  redirect("/sales-team");
}

/** The Sales Head's own percentage of the team's approved sales. Only the Super Admin can set it. */
export async function saveHeadRateAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("saleshead.rate");
  const parsed = headRateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { username, rate } = parsed.data;
  await connectDb();
  const head = await User.findOne({ username, role: "saleshead", active: true }).select("fullName").lean();
  if (!head) return fail("That Sales Head was not found.");
  await SalesTarget.updateOne({ username }, { $set: { rate, name: head.fullName || username } }, { upsert: true });
  await writeAudit(admin.username, "sales.head.rate.saved", { username, rate });
  revalidatePath("/sales-team");
  revalidatePath("/dashboard");
  return done(`Saved. ${head.fullName || username} earns ${rate}% of the team's approved sales.`);
}

/** The Super Admin sets when the company target starts and the day it must be reached. */
export async function saveTargetDatesAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("sales.deadline");
  const parsed = targetDatesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { start, deadline } = parsed.data;
  await connectDb();
  await SalesSetting.updateOne({ key: "sales" }, { $set: { targetStart: start, targetDeadline: deadline } }, { upsert: true });
  await writeAudit(admin.username, "sales.deadline.saved", { start, deadline });
  revalidatePath("/dashboard");
  revalidatePath("/sales-overview");
  return done(deadline ? "Deadline saved." : "Deadline removed. The target is for each month again.");
}

export async function saveSalesSettingsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("sales.targets");
  const parsed = salesSettingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  await connectDb();
  await SalesSetting.updateOne({ key: "sales" }, { $set: parsed.data }, { upsert: true });
  await writeAudit(admin.username, "sales.settings.saved", {});
  revalidatePath("/sales-settings");
  revalidatePath("/dashboard");
  return done("Settings saved.");
}
