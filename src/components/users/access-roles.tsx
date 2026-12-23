"use client";

import { Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { PAGE_ACCESS } from "@/lib/access-pages";
import { deleteAccessRoleAction, saveAccessRoleAction } from "@/server/access-role-actions";

export type AccessRoleItem = { id: string; name: string; pages: string[]; users: number };

/** Name and the pages ticked: the same form makes a role and changes one. */
function RoleForm({ role }: { role?: AccessRoleItem }) {
  // The boxes keep their own state, so closing the window (which resets the form) also clears the ticks.
  const list = useRef<HTMLDivElement>(null);
  const toggleAll = () => {
    const boxes = [...(list.current?.querySelectorAll<HTMLInputElement>('input[name="pages"]') ?? [])];
    const every = boxes.every((box) => box.checked);
    boxes.forEach((box) => { box.checked = !every; });
  };
  return (
    <ActionForm action={saveAccessRoleAction} submit={role ? "Save role" : "Create role"}>
      {role && <input type="hidden" name="id" value={role.id} />}
      <Field label="Role name" name="name" defaultValue={role?.name ?? ""} placeholder="e.g. Sales Support" />
      <div className="mt-4 overflow-hidden rounded-xl border border-line">
        <div className="flex items-center justify-between bg-brand-50/60 px-4 py-2.5 text-sm font-semibold">
          <span>Pages this role can open</span>
          <button type="button" className="text-brand-700 hover:underline" onClick={toggleAll}>Select / clear all</button>
        </div>
        <div ref={list} className="divide-y divide-line">
          {[...new Set(PAGE_ACCESS.map((p) => p.group))].map((group) => (
            <div key={group}>
              <p className="border-l-4 border-brand-600 bg-brand-100 px-4 py-2 text-sm font-bold text-brand-800">{group}</p>
              <ul className="divide-y divide-line">
                {PAGE_ACCESS.filter((p) => p.group === group).map((p) => (
                  <li key={p.key}>
                    <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/40">
                      <span>{p.label}</span>
                      <input type="checkbox" name="pages" value={p.key} defaultChecked={role?.pages.includes(p.key) ?? false} className="h-4 w-4 accent-brand-600" />
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </ActionForm>
  );
}

/** Custom roles made by the Super Admin, with the pages each opens. A role is given to an employee in the list below. */
export function AccessRoles({ roles }: { roles: AccessRoleItem[] }) {
  const label = new Map<string, string>(PAGE_ACCESS.map((p) => [p.key, p.label]));
  return (
    <Card className="mb-6 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-brand-50/60 px-5 py-3">
        <h2 className="font-semibold">Roles &amp; pages</h2>
        <DialogButton large variant="primary" label="Add role" title="Add role" subtitle="Choose the pages people with this role can open." headerIcon={<ShieldCheck className="h-5 w-5" />} text="Add role" icon={undefined}>
          <RoleForm />
        </DialogButton>
      </div>
      {roles.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">No custom roles yet.</p>
      ) : (
        <ul className="grid gap-3 p-4 md:grid-cols-2">
          {roles.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink">{r.name}</p>
                  <p className="text-xs text-muted">{r.users} {r.users === 1 ? "person" : "people"} · {r.pages.length} {r.pages.length === 1 ? "page" : "pages"}</p>
                </div>
                <div className="flex items-center gap-1">
                  <DialogButton label={`Edit ${r.name}`} title="Edit role" subtitle="Choose the pages people with this role can open." headerIcon={<ShieldCheck className="h-5 w-5" />} icon={<Pencil className="h-4 w-4" />}>
                    <RoleForm role={r} />
                  </DialogButton>
                  <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title={`Delete ${r.name}?`} text="People with this role become normal employees again." confirmLabel="Delete" run={() => deleteAccessRoleAction(r.id)} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.pages.map((k) => <Badge key={k} tone="brand">{label.get(k) ?? k}</Badge>)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
