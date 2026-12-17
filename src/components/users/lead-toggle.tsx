"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { setTeamLeadAction } from "@/server/user-actions";

/** A tick that makes an employee login (HR_ ones included) a team lead for now; unticked they are a normal employee again. */
export function LeadToggle({ username, role, on }: { username: string; role: string; on: boolean }) {
  const [checked, setChecked] = useState(on);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (role !== "employee") return <span className="text-muted">—</span>;
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="h-4 w-4 accent-brand-600"
        checked={checked}
        disabled={pending}
        aria-label={`Team lead: ${username}`}
        onChange={(event) => {
          const next = event.target.checked;
          setChecked(next);
          start(async () => {
            const result = await setTeamLeadAction(username, next);
            toast(result.ok, result.message);
            if (!result.ok) setChecked(!next);
          });
        }}
      />
      {checked ? "Team lead" : "Employee"}
    </label>
  );
}
