import "server-only";
import { cache } from "react";
import { connectDb } from "@/lib/db";
import { ScoreSetting } from "@/models/score-setting";

const savedStart = cache(async () => {
  await connectDb();
  return ScoreSetting.findOne({ key: "score" }).select("startDate startTime personalStarts").lean();
});

/** The day scores start counting from (YYYY-MM-DD), or an empty string when the Super Admin has not set one. */
export const scoreStartDate = cache(async (): Promise<string> => (await savedStart())?.startDate ?? "");

/** The time of that day (HH:mm, Sri Lanka time) scores start counting from. Midnight when none is saved. */
export const scoreStartTime = cache(async (): Promise<string> => (await savedStart())?.startTime || "00:00");

export type PersonalStarts = Record<string, { date: string; time: string }>;

/** People whose own score starts from their own day and time, by username. */
export const personalStarts = cache(async (): Promise<PersonalStarts> => {
  const rows = (await savedStart())?.personalStarts ?? [];
  return Object.fromEntries(rows.map((r) => [r.username, { date: r.date, time: r.time || "00:00" }]));
});
