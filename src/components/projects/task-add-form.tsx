"use client";

import { useState } from "react";
import { SelectField } from "@/components/ui/field";
import { QuickTaskForm } from "@/components/projects/quick-task-form";

type MilestoneOption = { id: string; title: string; department: "software" | "marketing"; finished: boolean; assignees: string[]; startDate?: string; dueDate?: string };

/** Add task on the Tasks page: pick the project, then the same form the Projects list uses (milestone, person, hours, dates). */
export function TaskAddForm({ projects, milestones, employees }: {
  projects: { code: string; name: string }[];
  milestones: Record<string, MilestoneOption[]>;
  employees: { username: string; label: string; marketing: boolean; any?: boolean }[];
}) {
  const [code, setCode] = useState("");
  return (
    <div className="space-y-3">
      <SelectField label="Project" required name="project" value={code} onChange={(event) => setCode(event.target.value)}>
        <option value="" disabled>{projects.length ? "Choose a project" : "No active projects yet"}</option>
        {projects.map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}
      </SelectField>
      {code && <QuickTaskForm key={code} projectCode={code} milestones={milestones[code] ?? []} employees={employees} />}
    </div>
  );
}
