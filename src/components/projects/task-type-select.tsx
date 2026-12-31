"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { SelectField } from "@/components/ui/field";
import { TASK_TYPES } from "@/lib/task-type";
import { OTHER_WORK, PICKED } from "@/lib/work-types";

type Work = { me: string; people: string[]; types: string[]; marketing: { id: string; name: string }[] };
const WorkContext = createContext<Work>({ me: "", people: [], types: [], marketing: [] });

/** Gives every task form the types the Super Admin made and who they are for (set in the dashboard layout). */
export function WorkTypesProvider({ value, children }: { value: Work; children: React.ReactNode }) {
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

/**
 * The Task type box of a task form. It follows the person picked in "Assigned to": the people chosen on the dashboard get the design and video types,
 * other marketing tasks get the marketing types, and any other task has no type box.
 */
export function TaskTypeSelect({ department, value = "", assignee, manager = true }: { department: string; value?: string; assignee?: string; manager?: boolean }) {
  const { me, people, types, marketing } = useContext(WorkContext);
  const box = useRef<HTMLSpanElement>(null);
  const [person, setPerson] = useState(assignee || (manager ? "" : me));

  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form || !manager) return;
    // Read after the change is on the page: choosing another milestone also empties "Assigned to".
    const read = () => setTimeout(() => setPerson((form.elements.namedItem("assigneeCode") as HTMLSelectElement | null)?.value ?? ""), 0);
    form.addEventListener("change", read);
    form.addEventListener("reset", read);
    return () => { form.removeEventListener("change", read); form.removeEventListener("reset", read); };
  }, [manager]);

  const design = people.includes(person);
  const options: (readonly [string, string])[] = design ? types.map((name) => [`${PICKED}${name}`, name] as const) : department === "marketing" ? [...marketing.map((t) => [t.id, t.name] as const), ["other", OTHER_WORK]] : [];
  // A type saved earlier from the other list stays selectable, so opening and saving a task never loses it.
  const saved = value && !options.some(([id]) => id === value) ? TASK_TYPES.find(([id]) => id === value) : undefined;
  return (
    <>
      <span ref={box} hidden />
      {options.length > 0 && (
        <SelectField key={design ? "design" : "marketing"} label="Task type" name="taskType" defaultValue={saved || options.some(([id]) => id === value) ? value : ""}>
          <option value="">Pick from the title</option>
          {[...options, ...(saved ? [saved] : [])].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </SelectField>
      )}
    </>
  );
}
