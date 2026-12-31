"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { lastMonth } from "@/lib/contribution-race";
import { monthLabel } from "@/lib/finance";
import { MAX_LEVELS } from "@/lib/race-levels";
import { raceSchema } from "@/schemas/race";
import { AwardMonth } from "@/models/award-month";
import { User } from "@/models/user";
import { RaceSetting } from "@/models/race-setting";
import type { ActionState } from "@/types";

/** The Super Admin changes last month's Employee of the Month, or takes it away (nobody). */
export async function saveAwardAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  const month = lastMonth();
  // The window was opened in an earlier month: that month is closed now.
  if (formData.get("month") !== month) return fail("A new month has started. Close this window and try again.");
  const username = String(formData.get("username") ?? "").trim();
  await connectDb();
  const person = username ? await User.findOne({ username, active: true, role: { $ne: "superadmin" } }).select("username fullName").lean() : null;
  if (username && !person) return { ok: false, message: "Choose a person from the list.", errors: { username: "Choose a person from the list." } };
  const name = person ? person.fullName || person.username : "";
  await AwardMonth.updateOne({ month }, { $set: { username, name, changedBy: admin.username } }, { upsert: true });
  await writeAudit(admin.username, "company.award.saved", { month, username });
  revalidatePath("/company-tasks");
  return done(person ? `${name} is Employee of the Month for ${monthLabel(month)}.` : `Nobody is shown for ${monthLabel(month)}.`);
}

/** The Super Admin names the levels, says how much each needs, and from which day work counts. */
export async function saveRaceAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const rows = Array.from({ length: MAX_LEVELS }, (_row, row) => ({ row, name: text(`name${row}`), need: text(`need${row}`) })).filter((r) => r.name || r.need);
  const parsed = raceSchema.safeParse({ start: text("start"), levels: rows });
  if (!parsed.success) {
    // A problem inside a level is shown beside its own box: levels.2.name becomes name2.
    const issue = parsed.error.issues[0]!;
    const [first, index, key] = issue.path;
    if (first === "levels" && typeof index === "number") return { ok: false, message: issue.message, errors: { [`${String(key)}${rows[index]!.row}`]: issue.message } };
    return invalid(parsed.error);
  }
  await connectDb();
  await RaceSetting.updateOne({ key: "race" }, { $set: { start: parsed.data.start, levels: parsed.data.levels.map(({ name, need }) => ({ name, need })) } }, { upsert: true });
  await writeAudit(admin.username, "company.race.saved", { levels: parsed.data.levels.length });
  revalidateTag("contribution-race", "max");
  revalidatePath("/company-tasks");
  return done("Race saved.");
}
