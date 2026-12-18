"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { setTeamLeadAction } from "@/server/user-actions";

type Value = "" | "software" | "marketing";

/** Employee, or team lead of the Tech or the Marketing part. A team lead plans only that part, on the projects they are on. */
export function LeadToggle({ username, role, value }: { username: string; role: string; value: Value }) {
  const [current, setCurrent] = useState<Value>(value);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (role !== "employee") return <span className="text-muted">—</span>;
  return (
    <select
      className="h-9 rounded-lg border border-line bg-white px-2 text-sm font-medium"
      value={current}
      disabled={pending}
      aria-label={`Team lead: ${username}`}
      onChange={(event) => {
        const next = event.target.value as Value;
        const before = current;
        setCurrent(next);
        start(async () => {
          const result = await setTeamLeadAction(username, next);
          toast(result.ok, result.message);
          if (!result.ok) setCurrent(before);
        });
      }}
    >
      <option value="">Employee</option>
      <option value="software">Team lead · Tech</option>
      <option value="marketing">Team lead · Marketing</option>
    </select>
  );
}
