"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { ISO_DATE } from "@/lib/dates";
import { done, fail } from "@/lib/form";
import { ScoreSetting } from "@/models/score-setting";
import { User } from "@/models/user";
import type { ActionState } from "@/types";

/** Super Admin: scores count only from this day on. Leave it empty to count everything again. */
export async function saveScoreStartAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("productivity.view");
  const startDate = String(formData.get("startDate") ?? "").trim();
  if (startDate && !ISO_DATE.test(startDate)) return fail("Choose a valid date.");
  const rawTime = String(formData.get("startTime") ?? "").trim();
  if (rawTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) return fail("Choose a valid time.");
  const startTime = startDate && rawTime ? rawTime : "00:00";
  await connectDb();
  await ScoreSetting.updateOne({ key: "score" }, { $set: { startDate, startTime } }, { upsert: true });
  await writeAudit(admin.username, "score.start.saved", { startDate, startTime });
  // The standings are saved for 15 minutes under the start date, so a new date is used straight away.
  revalidatePath("/", "layout");
  return done(startDate ? `Scores now count from ${startDate} ${startTime}.` : "Scores count everything again.");
}

/** Super Admin: one person's score and place start again from this moment. Everyone else keeps the company start. */
export async function savePersonalStartAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("productivity.view");
  const username = String(formData.get("username") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const rawTime = String(formData.get("time") ?? "").trim();
  if (!username) return fail("Choose a person.");
  if (!ISO_DATE.test(date)) return fail("Choose a valid date.");
  if (rawTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) return fail("Choose a valid time.");
  const time = rawTime || "00:00";
  await connectDb();
  if (!(await User.exists({ username, active: true }))) return fail("That person was not found.");
  await ScoreSetting.updateOne({ key: "score" }, { $pull: { personalStarts: { username } } }, { upsert: true });
  await ScoreSetting.updateOne({ key: "score" }, { $push: { personalStarts: { username, date, time } } });
  await writeAudit(admin.username, "score.personalstart.saved", { username, date, time });
  revalidatePath("/", "layout");
  return done(`${username} now counts from ${date} ${time}.`);
}

/** Super Admin: this person counts from the company start again. */
export async function removePersonalStartAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("productivity.view");
  const username = String(formData.get("username") ?? "").trim();
  if (!username) return fail("Choose a person.");
  await connectDb();
  await ScoreSetting.updateOne({ key: "score" }, { $pull: { personalStarts: { username } } });
  await writeAudit(admin.username, "score.personalstart.removed", { username });
  revalidatePath("/", "layout");
  return done(`${username} uses the company start again.`);
}
