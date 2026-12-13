"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { ISO_DATE } from "@/lib/dates";
import { done, fail } from "@/lib/form";
import { ScoreSetting } from "@/models/score-setting";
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
