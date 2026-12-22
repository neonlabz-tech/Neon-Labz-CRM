"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { setAccessRoleAction } from "@/server/access-role-actions";
import { setTeamLeadAction } from "@/server/user-actions";

/** One choice per employee: a normal employee, a team lead of Tech or Marketing, or one of the custom roles. */
export function RoleSelect({ username, role, value, roles }: { username: string; role: string; value: string; roles: { id: string; name: string }[] }) {
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (role !== "employee") return <span className="text-muted">—</span>;
  return (
    <select
      className="h-9 rounded-lg border border-line bg-white px-2 text-sm font-medium"
      value={current}
      disabled={pending}
      aria-label={`Role: ${username}`}
      onChange={(event) => {
        const next = event.target.value;
        const before = current;
        setCurrent(next);
        start(async () => {
          // Only one of the two is kept: picking a lead clears the custom role and the other way round.
          const lead = next.startsWith("lead:") ? (next.slice(5) as "software" | "marketing") : "";
          const roleId = next.startsWith("role:") ? next.slice(5) : "";
          const first = await setTeamLeadAction(username, lead);
          const result = first.ok ? await setAccessRoleAction(username, roleId) : first;
          toast(result.ok, result.message);
          if (!result.ok) setCurrent(before);
        });
      }}
    >
      <option value="">Employee</option>
      <option value="lead:software">Team lead · Tech</option>
      <option value="lead:marketing">Team lead · Marketing</option>
      {roles.length > 0 && (
        <optgroup label="★ CUSTOM ROLES" className="bg-brand-100 font-bold text-brand-800">
          {roles.map((r) => <option key={r.id} value={`role:${r.id}`} className="bg-white font-medium text-ink">{r.name}</option>)}
        </optgroup>
      )}
    </select>
  );
}
