import { z } from "zod";
import { ISO_DATE } from "@/lib/dates";

const date = z.string().trim().default("").refine((v) => v === "" || ISO_DATE.test(v), "Choose a valid date.");

export const companyTaskSchema = z.object({
  id: z.string().trim().default(""),
  title: z.string().trim().min(2, "Enter the task title.").max(120, "Keep the title under 120 characters."),
  description: z.string().trim().max(6000, "Keep the description shorter.").default(""),
  dueDate: date,
  // Left empty means no limit (saved as 0): anyone can take it.
  members: z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number("Enter how many people it needs.").int("Use a whole number.").min(0, "Use 1 or more, or leave it empty.").max(50, "That is too many people.")),
});
