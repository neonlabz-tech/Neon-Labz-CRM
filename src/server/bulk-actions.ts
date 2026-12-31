"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { nextSeq, taskCode } from "@/lib/counters";
import { dateIsAllowed, parseDuration } from "@/lib/dates";
import { parseCsv } from "@/lib/csv";
import { readXlsx } from "@/lib/xlsx-read";
import { PLAN_COLUMNS } from "@/lib/bulk-plan";
import { done, fail } from "@/lib/form";
import { notifyUsers } from "@/lib/notify";
import { findProject, marketingUsernames, otherUsernames, recomputeMilestone, syncProjectStatus, validEmployeeCodes } from "@/lib/project-access";
import { canManageDepartment, defaultDepartment, projectRole, type Department, type ProjectType } from "@/lib/projects";
import { Client } from "@/models/client";
import { Milestone } from "@/models/milestone";
import { Task } from "@/models/task";
import type { ActionState } from "@/types";

const MAX_ROWS = 300;
const PRIORITIES = ["critical", "high", "medium", "low"];

/** Accepts YYYY-MM-DD, DD-MM-YYYY and DD/MM/YYYY (what Excel often turns dates into). Returns "" when empty, null when wrong. */
function toIso(value: string): string | null {
  const v = value.trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  // Excel keeps a date as the number of days since 1899-12-30.
  if (/^\d{5}(\.0+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86_400_000).toISOString().slice(0, 10);
  const m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return Number.isNaN(Date.parse(`${iso}T12:00:00Z`)) ? null : iso;
}

type PlanMilestone = { key: string; title: string; start: string; due: string; department: Department; people: string[]; row: number; existingId: string | null };
type PlanTask = { milestoneKey: string; title: string; priority: string; person: string; start: string; due: string; hours: number; details: string };

/** Checks the whole file, then adds everything. If any row is wrong nothing is added, and the rows to fix are listed. */
export async function importPlanAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("projects.manage");
  const code = String(formData.get("projectCode") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose the filled template (a .csv file).");
  if (file.size > 400_000) return fail("The file is too large. Split it into smaller files.");
  const project = await findProject(user, code);
  if (!project) return fail("Project not found.");
  const type = project.type as ProjectType;

  let table: string[][];
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    table = bytes.subarray(0, 2).toString("latin1") === "PK" ? readXlsx(bytes) : parseCsv(bytes.toString("utf8"));
  } catch {
    return fail("This file could not be read. Use the template, saved as Excel (.xlsx) or CSV.");
  }
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const missing = PLAN_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) return fail(`This is not the template. Missing columns: ${missing.join(", ")}. Download the template again.`);
  const col = (row: string[], name: (typeof PLAN_COLUMNS)[number]) => (row[header.indexOf(name)] ?? "").trim();
  const dataRows = table.slice(1).map((cells, i) => ({ cells, line: i + 2 })).filter((r) => !(col(r.cells, "milestone").toLowerCase().startsWith("example milestone") && (toIso(col(r.cells, "milestone_due")) ?? "").startsWith("2030-")));
  if (!dataRows.length) return fail("The file has no rows. Fill the template and try again.");
  if (dataRows.length > MAX_ROWS) return fail(`Add at most ${MAX_ROWS} rows at a time.`);

  await connectDb();
  const errors: string[] = [];
  const bad = (line: number, text: string) => errors.push(`Row ${line}: ${text}`);
  const marketingSet = await marketingUsernames();
  const anyTeam = user.role === "superadmin" ? await otherUsernames() : new Set<string>();
  const guestClient = Boolean(await Client.exists({ code: project.clientCode, $or: [{ guest: true }, { early: true }] }));
  const known = await Milestone.find({ projectId: project._id }).select("title department assignees startDate dueDate").lean();
  const outsideProject = (d: string) => Boolean(d) && ((project.startDate && d < project.startDate) || (project.dueDate && d > project.dueDate));

  const milestones = new Map<string, PlanMilestone>();
  const tasks: PlanTask[] = [];
  const peopleChecked = new Map<string, string[]>();
  const valid = async (codes: string[]) => {
    const key = codes.join(" ");
    if (!peopleChecked.has(key)) peopleChecked.set(key, await validEmployeeCodes(codes, user));
    return peopleChecked.get(key) ?? [];
  };

  let lastKey = "";
  for (const { cells, line } of dataRows) {
    const title = col(cells, "milestone");
    const key = (title || lastKey).toLowerCase();
    if (!key) { bad(line, "milestone name is empty."); continue; }
    lastKey = key;
    let ms = milestones.get(key);
    if (!ms) {
      const old = known.find((k) => k.title.trim().toLowerCase() === key);
      const start = toIso(col(cells, "milestone_start"));
      const due = toIso(col(cells, "milestone_due"));
      const teamText = col(cells, "team").toLowerCase();
      const peopleText = col(cells, "milestone_people").toUpperCase().split(/[\s;,]+/).filter(Boolean);
      if (start === null || due === null) { bad(line, "milestone dates must look like 2030-01-31."); continue; }
      let department: Department = old ? (old.department as Department) : type === "both" ? (teamText as Department) : defaultDepartment(type);
      if (!old && type === "both" && teamText !== "software" && teamText !== "marketing") { bad(line, "team must be software or marketing."); department = "software"; }
      if (!canManageDepartment(projectRole(user), type, department)) { bad(line, `you cannot manage ${department} milestones in this project.`); continue; }
      let people = old ? old.assignees : [];
      if (!old) {
        if (!due) { bad(line, "milestone_due is required for a new milestone."); continue; }
        if (start && due < start) { bad(line, "milestone_due is before milestone_start."); continue; }
        if (outsideProject(start) || outsideProject(due)) { bad(line, `milestone dates must be within the project (${project.startDate || "…"} → ${project.dueDate || "…"}).`); continue; }
        if (department === "marketing" && !guestClient && ((start && !dateIsAllowed(start)) || !dateIsAllowed(due))) { bad(line, "marketing milestone dates cannot be before today."); continue; }
        people = await valid(peopleText);
        if (!peopleText.length || people.length !== peopleText.length) { bad(line, "milestone_people must be active login codes you may assign (for example EMP001 EMP002)."); continue; }
        if (people.some((p) => !anyTeam.has(p) && marketingSet.has(p) !== (department === "marketing"))) { bad(line, `milestone_people must all be from the ${department} team.`); continue; }
      }
      ms = { key, title: old ? old.title : title || key, start: old ? old.startDate : start, due: old ? old.dueDate : due, department, people, row: line, existingId: old ? String(old._id) : null };
      milestones.set(key, ms);
    }

    const taskTitle = col(cells, "task");
    if (!taskTitle) continue;
    const priority = (col(cells, "priority") || "medium").toLowerCase();
    const person = col(cells, "task_person").toUpperCase();
    const start = toIso(col(cells, "task_start"));
    const due = toIso(col(cells, "task_due"));
    const hours = parseDuration(col(cells, "estimated_hours"));
    if (taskTitle.length > 200) { bad(line, "task name is too long."); continue; }
    if (!PRIORITIES.includes(priority)) { bad(line, "priority must be critical, high, medium or low."); continue; }
    if (start === null || due === null) { bad(line, "task dates must look like 2030-01-31."); continue; }
    if (start && due && due < start) { bad(line, "task_due is before task_start."); continue; }
    if (!Number.isFinite(hours) || hours < 5 / 60 || hours > 200) { bad(line, "estimated_hours is required: at least 5 minutes, for example 3, 1.5, 45m or 1h 30m."); continue; }
    if (person && !ms.people.includes(person)) { bad(line, `task_person ${person} is not on the milestone “${ms.title}”.`); continue; }
    const outside = (d: string) => Boolean(d) && ((ms.start && d < ms.start) || (ms.due && d > ms.due));
    if (outside(start) || outside(due)) { bad(line, `task dates must be within the milestone (${ms.start || "…"} → ${ms.due || "…"}).`); continue; }
    tasks.push({ milestoneKey: key, title: taskTitle, priority, person, start, due, hours, details: col(cells, "details").slice(0, 12000) });
  }

  if (errors.length) {
    const shown = errors.slice(0, 6).join("  ·  ");
    return fail(`Nothing was added. Fix ${errors.length} row${errors.length === 1 ? "" : "s"} and upload again. ${shown}${errors.length > 6 ? `  ·  and ${errors.length - 6} more.` : ""}`);
  }

  // Everything is valid: add the milestones, then the tasks.
  const ids = new Map<string, import("mongoose").Types.ObjectId>();
  let newMilestones = 0;
  for (const ms of milestones.values()) {
    if (ms.existingId) { ids.set(ms.key, (known.find((k) => String(k._id) === ms.existingId)!)._id); continue; }
    const created = await Milestone.create({ title: ms.title, startDate: ms.start, dueDate: ms.due, department: ms.department, assignees: ms.people, projectId: project._id });
    ids.set(ms.key, created._id);
    newMilestones += 1;
    const lane = ms.department === "marketing" ? "marketingAssignees" : "assignees";
    project[lane] = [...new Set([...project[lane], ...ms.people])];
    await notifyUsers(ms.people, `${user.username} added you to the milestone “${ms.title}” on ${project.name}.`, `/projects/${code}`);
  }
  await project.save();
  const perPerson = new Map<string, number>();
  for (const t of tasks) {
    const ms = milestones.get(t.milestoneKey)!;
    await Task.create({ title: t.title, priority: t.priority, assigneeCode: t.person, startDate: t.start, dueDate: t.due, estimatedHours: Math.round(t.hours * 1000) / 1000, description: t.details, status: "not-started", department: ms.department, milestoneId: ids.get(t.milestoneKey), projectId: project._id, code: taskCode(await nextSeq("task")), createdBy: user.username });
    if (t.person) perPerson.set(t.person, (perPerson.get(t.person) ?? 0) + 1);
  }
  for (const id of ids.values()) await recomputeMilestone(id);
  await syncProjectStatus(project._id);
  for (const [person, count] of perPerson) await notifyUsers([person], `${user.username} assigned you ${count} new task${count === 1 ? "" : "s"} on ${project.name}.`, `/projects/${code}`);
  await writeAudit(user.username, "plan.imported", { project: project.name, milestones: newMilestones, tasks: tasks.length });

  for (const path of ["/projects", "/milestones", "/my-work", "/my-projects", `/projects/${code}`]) revalidatePath(path);
  return done(`Added ${newMilestones} new milestone${newMilestones === 1 ? "" : "s"} and ${tasks.length} task${tasks.length === 1 ? "" : "s"}.`);
}
