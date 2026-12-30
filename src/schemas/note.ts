import { z } from "zod";
import { ISO_DATE } from "@/lib/dates";

export const noteSchema = z.object({
  id: z.string().optional(),
  text: z.string().trim().min(1, "Write what you need to remember.").max(300, "Keep it under 300 characters."),
  date: z.string().regex(ISO_DATE, "Choose a date.").or(z.literal("")).default(""),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.").or(z.literal("")).default(""),
}).refine((v) => !v.time || v.date !== "", { path: ["date"], message: "Choose a date for this time." });
