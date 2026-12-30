import { UserCheck, Users, UserX } from "lucide-react";
import Link from "next/link";
import { EmployeeForm } from "@/components/hrms/forms";
import { Badge } from "@/components/ui/badge";
import { ColorCard, EmptyState } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { AddLink, Panel } from "@/components/ui/panel";
import { RowActions } from "@/components/ui/row-actions";
import { connectDb } from "@/lib/db";
import { EMPLOYMENT_STATUSES } from "@/lib/hrms";
import { isId } from "@/lib/project-access";
import { escapeRegex, pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { formatPhone } from "@/lib/phone";
import { deleteEmployeeAction } from "@/server/hrms-actions";
import { Department, Employee } from "@/models/hrms";

/** Everyone who is not active any more, whatever the reason. */
const INACTIVE = "inactive";

export const metadata = { title: "HR · Employees" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const department = param(sp, "department");
  const page = pageOf(sp);
  const edit = param(sp, "edit");
  const adding = param(sp, "new") === "1";

  const filter: Record<string, unknown> = {};
  if (EMPLOYMENT_STATUSES.includes(status as never)) filter.status = status;
  if (status === INACTIVE) filter.status = { $ne: "Active" };
  if (isId(department)) filter.department = department;
  if (q) { const rx = new RegExp(escapeRegex(q), "i"); filter.$or = [{ name: rx }, { email: rx }, { username: rx }]; }

  await connectDb();
  const [departments, rows, total, editing, counts] = await Promise.all([
    Department.find().select("name").sort({ name: 1 }).lean(),
    Employee.find(filter).select("username name email phone join title status memberType department workType").sort({ name: 1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Employee.countDocuments(filter),
    isId(edit) ? Employee.findById(edit).lean() : null,
    Employee.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const countOf = (name: string) => counts.find((c) => c._id === name)?.n ?? 0;
  const everyone = counts.reduce((sum, c) => sum + c.n, 0);
  const active = countOf("Active");
  const reasons = EMPLOYMENT_STATUSES.filter((s) => s !== "Active" && countOf(s) > 0).map((s) => `${countOf(s)} ${s.toLowerCase()}`).join(" · ");
  const cards = [
    { label: "All employees", value: everyone, hint: "Active and inactive", tone: 0, icon: <Users />, href: "/hrms" },
    { label: "Active", value: active, hint: "Working now", tone: 3, icon: <UserCheck />, href: "/hrms?status=Active" },
    { label: "Inactive", value: everyone - active, hint: reasons || "Nobody has left", tone: 2, icon: <UserX />, href: `/hrms?status=${INACTIVE}` },
  ];
  const options = departments.map((d) => ({ id: String(d._id), name: d.name }));
  const nameOf = new Map(options.map((d) => [d.id, d.name]));
  const known = ["Intern", "Trainee", "Junior", "Associate", "Senior", "Manager"];

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {cards.map((c) => <Link prefetch={false} key={c.label} href={c.href} className="grid rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md"><ColorCard label={c.label} value={c.value} hint={c.hint} tone={c.tone} icon={c.icon} /></Link>)}
      </div>
      <div className="mb-4 flex justify-end"><AddLink href="?new=1">Add employee</AddLink></div>
      {(adding || editing) && (
        <Panel title={editing ? "Edit employee" : "Add employee"} closeHref="/hrms">
          <EmployeeForm
            departments={options}
            values={editing ? {
              id: String(editing._id), name: editing.name, email: editing.email, phone: editing.phone, join: editing.join,
              role: known.includes(editing.title) ? editing.title : "Custom Role", customRole: known.includes(editing.title) ? "" : editing.title,
              status: editing.status, department: String(editing.department), memberType: editing.memberType, username: editing.username, workType: editing.workType ?? "Full-time",
            } : { name: "", email: "", phone: "", join: "", role: "Intern", customRole: "", status: "Active", department: "", memberType: "team" }}
          />
        </Panel>
      )}
      <SearchBar q={q} placeholder="Search by name, email or login" filters={[
        { name: "department", label: "All departments", value: department, options: options.map((d) => ({ value: d.id, label: d.name })) },
        { name: "status", label: "All statuses", value: status, options: [...EMPLOYMENT_STATUSES.map((s) => ({ value: s as string, label: s as string })), { value: INACTIVE, label: "All inactive" }] },
      ]} />
      {rows.length === 0 ? <EmptyState title={everyone ? "No employees here" : "No employees yet"} text={everyone ? "Change the search or the filter." : "Add a department first, then add the people in it."} /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          columns={[
            { header: "Employee", cell: (r) => <span>{r.name} <span className="font-normal text-muted">· {r.username}</span></span> },
            { header: "Department", cell: (r) => nameOf.get(String(r.department)) ?? "—" },
            { header: "Role", cell: (r) => `${r.title} · ${r.username.startsWith("SH_") ? "Sales Head" : r.memberType === "admin" ? "Admin" : "Team"}${r.workType && r.workType !== "Full-time" ? ` · ${r.workType}` : ""}` },
            { header: "Contact", cell: (r) => <span>{r.email}<br /><span className="text-muted">{formatPhone(r.phone)}</span></span> },
            { header: "Joined", cell: (r) => r.join },
            { header: "Status", cell: (r) => <Badge tone={r.status === "Active" ? "success" : "danger"}>{r.status}</Badge> },
            { header: "Actions", cell: (r) => <RowActions id={String(r._id)} editHref={`?edit=${r._id}`} remove={{ action: deleteEmployeeAction, title: "Delete this employee?", text: "Their login is removed too. People with leave or payroll records cannot be deleted; change the status instead." }} /> },
          ]}
        />
      )}
      <Pagination page={page} total={total} query={{ q, status, department }} />
    </>
  );
}
