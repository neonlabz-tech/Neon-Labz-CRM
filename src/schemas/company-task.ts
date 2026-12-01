import { z } from "zod";
import { ISO_DATE } from "@/lib/dates";

const date = z.string().trim().default("").refine((v) => v === "" || ISO_DATE.test(v), "Choose a valid date.");

export const companyMilestoneSchema = z.object({
  id: z.string().trim().default(""),
  title: z.string().trim().min(2, "Enter the milestone title.").max(120, "Keep the title under 120 characters."),
  description: z.string().trim().max(6000, "Keep the description shorter.").default(""),
  dueDate: date,
  people: z.coerce.number("Enter how many people it needs.").int("Use a whole number.").min(1, "At least 1 person.").max(50, "That is too many people."),
});

export const companyTaskSchema = z.object({
  id: z.string().trim().default(""),
  milestoneId: z.string().trim().min(1, "Choose a milestone."),
  title: z.string().trim().min(2, "Enter the task title.").max(120, "Keep the title under 120 characters."),
  description: z.string().trim().max(6000, "Keep the description shorter.").default(""),
  dueDate: date,
});
