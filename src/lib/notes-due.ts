import "server-only";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { Note } from "@/models/note";

export type DueNote = { id: string; text: string; date: string; time: string };

/** The person's own notes for today or already late: the number beside "My notes" in the menu, and what the reminder shows. */
export async function notesDue(username: string): Promise<DueNote[]> {
  await connectDb();
  const notes = await Note.find({ owner: username, done: false, date: { $gt: "", $lte: todayISO() } }).select("text date time").sort({ date: 1, time: 1 }).limit(300).lean();
  return notes.map((n) => ({ id: String(n._id), text: n.text, date: n.date, time: n.time }));
}
