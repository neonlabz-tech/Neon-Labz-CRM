"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done } from "@/lib/form";
import { DEFAULT_MARKETING_TYPES, MAX_WORK_TYPES, OTHER_WORK, PICKED, PICKED_MARKETING } from "@/lib/work-types";
import { Task } from "@/models/task";
import { User } from "@/models/user";
import { WorkTypeSetting } from "@/models/work-type-setting";
import type { ActionState } from "@/types";

type Line = { id: string; was: string; name: string; words: string };
const problem = (field: string, message: string): ActionState => ({ ok: false, message, errors: { [field]: message } });

/** The filled rows of the form, or what is wrong with them. */
function readLines(formData: FormData): { lines: Line[] } | { error: ActionState } {
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const lines: Line[] = [];
  for (let i = 0; i < MAX_WORK_TYPES; i += 1) {
    const name = text(`name${i}`), words = text(`words${i}`);
    if (!name && !words) continue;
    if (!name) return { error: problem(`name${i}`, "Enter the type name.") };
    if (name.length > 40) return { error: problem(`name${i}`, "Keep the name under 40 letters.") };
    if (words.length > 200) return { error: problem(`words${i}`, "Keep the words under 200 letters.") };
    if (name.toLowerCase() === OTHER_WORK.toLowerCase() || lines.some((t) => t.name.toLowerCase() === name.toLowerCase())) return { error: problem(`name${i}`, "This type is already in the list.") };
    lines.push({ id: text(`id${i}`), was: text(`was${i}`), name, words });
  }
  return lines.length ? { lines } : { error: problem("name0", "Add at least one type.") };
}

/** Tasks that had a renamed type picked follow it to the new name. One update for all, so two names can also be swapped. */
async function followRenames(prefix: string, lines: Line[]) {
  const renamed = lines.filter((l) => l.was && l.was !== l.name);
  if (!renamed.length) return;
  await Task.updateMany(
    { taskType: { $in: renamed.map((r) => prefix + r.was) } },
    [{ $set: { taskType: { $switch: { branches: renamed.map((r) => ({ case: { $eq: ["$taskType", prefix + r.was] }, then: prefix + r.name })), default: "$taskType" } } } }],
    { updatePipeline: true }
  );
}

function refresh() {
  revalidatePath("/dashboard");
  revalidatePath("/my-projects");
  return done("Task types saved.");
}

/** The Super Admin says which design and video types there are, the words that point to each, and whose tasks are shown. */
export async function saveWorkTypesAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("users.manage");
  const read = readLines(formData);
  if ("error" in read) return read.error;
  await connectDb();
  const wanted = formData.getAll("people").map(String);
  const people = (await User.find({ username: { $in: wanted }, role: "employee" }).select("username").sort({ username: 1 }).lean()).map((u) => u.username);
  await WorkTypeSetting.updateOne({ key: "work-types" }, { $set: { people, types: read.lines.map(({ name, words }) => ({ name, words })) } }, { upsert: true });
  await followRenames(PICKED, read.lines);
  await writeAudit(admin.username, "work.types.saved", { types: read.lines.length, people: people.length });
  return refresh();
}

/** The same for the Marketing head's types. A type the CRM knows keeps its id when it is renamed, so its tasks and points stay with it. */
export async function saveMarketingTypesAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("users.manage");
  const read = readLines(formData);
  if ("error" in read) return read.error;
  const known = new Set(DEFAULT_MARKETING_TYPES.map((t) => t.id));
  const used = new Set(read.lines.map((l) => l.id).filter((id) => known.has(id)));
  const marketing = read.lines.map((line) => {
    if (known.has(line.id)) return { id: line.id, name: line.name, words: line.words };
    // Typing back the name of a type that was removed brings that type back.
    const back = DEFAULT_MARKETING_TYPES.find((t) => !used.has(t.id) && t.name.toLowerCase() === line.name.toLowerCase());
    if (back) used.add(back.id);
    return { id: back?.id ?? "", name: line.name, words: line.words };
  });
  await connectDb();
  await WorkTypeSetting.updateOne({ key: "work-types" }, { $set: { marketing } }, { upsert: true });
  await followRenames(PICKED_MARKETING, read.lines.filter((l) => !l.id));
  await writeAudit(admin.username, "marketing.types.saved", { types: marketing.length });
  return refresh();
}
