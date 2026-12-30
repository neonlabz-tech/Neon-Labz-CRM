import { z } from "zod";
import { ISO_DATE } from "@/lib/dates";
import { DEPARTMENTS, PROJECT_STATUS, PROJECT_TYPES } from "@/lib/projects";
import { TASK_TYPES } from "@/lib/task-type";

const day = z.union([z.literal(""), z.string().regex(ISO_DATE, "Choose a valid date.")]).default("");
const start = z.string({ error: "Choose a start date." }).regex(ISO_DATE, "Choose a start date.");
const due = z.string({ error: "Choose a due date." }).regex(ISO_DATE, "Choose a due date.");
const ordered = (v: { startDate: string; dueDate: string }) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate;
const orderedMsg = { path: ["dueDate"], message: "Due date must be on or after the start date." };

export const projectSchema = z
  .object({
    clientCode: z.string({ error: "Choose a client." }).min(1, "Choose a client."),
    name: z.string().trim().min(1, "Project name is required.").max(160),
    type: z.enum(PROJECT_TYPES),
    startDate: start,
    dueDate: due,
    description: z.string().trim().max(3000).default(""),
  })
  .refine(ordered, orderedMsg);

export const projectUpdateSchema = z
  .object({
    code: z.string().min(1),
    name: z.string().trim().min(1, "Project name is required.").max(160),
    status: z.enum(Object.keys(PROJECT_STATUS) as [keyof typeof PROJECT_STATUS]),
    startDate: day,
    dueDate: day,
    description: z.string().trim().max(3000).default(""),
  })
  .refine(ordered, orderedMsg);

const codes = z.array(z.string().trim().toUpperCase()).default([]);

export const milestoneSchema = z
  .object({
    projectCode: z.string().min(1),
    id: z.string().optional(),
    title: z.string().trim().min(1, "Milestone name is required.").max(160),
    startDate: day,
    dueDate: z.string().min(1, "Due date is required.").regex(ISO_DATE, "Choose a valid date."),
    department: z.enum(DEPARTMENTS),
    audience: z.enum(["", "pm", "marketing", "both"]).default(""),
    assignees: codes.refine((list) => list.some(Boolean), "Assign at least one employee to this milestone."),
  })
  .refine(ordered, orderedMsg);

export const taskSchema = z
  .object({
    id: z.string().optional(),
    projectCode: z.string().min(1),
    milestoneId: z.string().min(1, "Choose a milestone."),
    title: z.string().trim().min(1, "Task title is required.").max(200),
    priority: z.enum(["critical", "high", "medium", "low"]).default("medium"),
    assigneeCode: z.string().trim().toUpperCase().default(""),
    startDate: day,
    dueDate: day,
    /** Super Admin only: the day the work was really finished, for work done before it was added. */
    finishedOn: day,
    description: z.string().trim().max(12000).default(""),
    estimatedHours: z.coerce.number("Enter the hours (0 if it takes only minutes).").min(0, "Hours cannot be negative.").max(200, "That is too many hours."),
    estimatedMinutes: z.coerce.number("Enter the minutes.").int("Minutes must be a whole number.").min(0, "Minutes are 0 to 59.").max(59, "Minutes are 0 to 59.").default(0),
    status: z.enum(["not-started", "in-progress", "completed", "waiting", "done"]).default("not-started"),
    taskType: z.string().trim().refine((v) => v === "" || /^(work|mkt):.{1,40}$/.test(v) || TASK_TYPES.some(([id]) => id === v), "Choose a task type from the list.").optional(),
  })
  .refine(ordered, { path: ["dueDate"], message: "Due date cannot be before the start date." })
  .refine((v) => v.estimatedHours * 60 + v.estimatedMinutes >= 5, { path: ["estimatedHours"], message: "Enter the estimated time (at least 5 minutes)." })
  // The time is kept as hours: 1 h 30 min is 1.5.
  .transform(({ estimatedMinutes, ...v }) => ({ ...v, estimatedHours: Math.round((v.estimatedHours + estimatedMinutes / 60) * 1000) / 1000 }));
