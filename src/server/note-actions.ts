"use server";

import { isValidObjectId } from "mongoose";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { noteSchema } from "@/schemas/note";
import { Note } from "@/models/note";
import type { ActionState } from "@/types";

const MAX_OPEN = 300;

/** The number on the menu is in the layout, so that is refreshed too. Notes are private, so nothing goes to the activity log. */
const refresh = () => revalidatePath("/", "layout");

export async function saveNoteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = noteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = parsed.data;
  await connectDb();
  if (id) {
    const result = isValidObjectId(id) ? await Note.updateOne({ _id: id, owner: user.username }, data) : { matchedCount: 0 };
    if (!result.matchedCount) return fail("That task was not found.");
  } else {
    if ((await Note.countDocuments({ owner: user.username, done: false })) >= MAX_OPEN) return fail(`You have ${MAX_OPEN} open tasks. Tick or delete some first.`);
    await Note.create({ ...data, owner: user.username });
  }
  refresh();
  return done(id ? "Task saved." : "Task added.");
}

export async function tickNoteAction(id: string, ticked: boolean): Promise<ActionState> {
  const user = await requireUser();
  await connectDb();
  const result = isValidObjectId(id) ? await Note.updateOne({ _id: id, owner: user.username }, { done: Boolean(ticked), doneAt: ticked ? new Date() : null }) : { matchedCount: 0 };
  if (!result.matchedCount) return fail("That task was not found.");
  refresh();
  return done(ticked ? "Done." : "Back on your list.");
}

export async function deleteNoteAction(id: string): Promise<ActionState> {
  const user = await requireUser();
  await connectDb();
  const result = isValidObjectId(id) ? await Note.deleteOne({ _id: id, owner: user.username }) : { deletedCount: 0 };
  if (!result.deletedCount) return fail("That task was not found.");
  refresh();
  return done("Task deleted.");
}
