import { csvCell } from "./csv";

/** The one template for milestones and tasks. A row is one task; the milestone columns are read on the first row of each milestone. */
export const PLAN_COLUMNS = [
  "milestone", "milestone_start", "milestone_due", "team", "milestone_people",
  "task", "priority", "task_person", "task_start", "task_due", "estimated_hours", "details",
] as const;

export const PLAN_HELP = [
  "milestone: the milestone name. Rows with the same name go into the same milestone.",
  "milestone_start / milestone_due: dates as YYYY-MM-DD (due is required on the first row of a milestone).",
  "team: software or marketing (only needed when the project has both).",
  "milestone_people: login codes of the people on the milestone, exactly as in People & logins (for example EMP_001 EMP_002), separated by a space. Write them on the first row of the milestone.",
  "task: the task name. Leave empty to add only the milestone.",
  "priority: critical, high, medium or low (empty = medium).",
  "task_person: one login code, and it must be one of the milestone_people (for example EMP_001).",
  "task_start / task_due: dates as YYYY-MM-DD, inside the milestone dates.",
  "estimated_hours: required. Hours or minutes, for example 3, 1.5, 45m or 1h 30m (at least 5 minutes).",
  "details: optional notes.",
];

export function planTemplate(): string {
  const rows = [
    [...PLAN_COLUMNS],
    ["Example milestone (delete these example rows)", "2030-01-01", "2030-01-31", "software", "EMP_001 EMP_002", "Design the login page", "high", "EMP_001", "2030-01-02", "2030-01-10", "6", "Mobile and desktop"],
    ["Example milestone (delete these example rows)", "", "", "", "", "Build the login API", "medium", "EMP_002", "2030-01-05", "2030-01-15", "8", ""],
  ];
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
