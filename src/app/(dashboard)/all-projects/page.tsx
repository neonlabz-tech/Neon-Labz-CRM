import { Code2, FolderKanban, Layers, Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { PeriodFilter } from "@/components/finance/period-filter";
import { ArchiveProject, DeleteProject } from "@/components/projects/project-actions";
import { Badge } from "@/components/ui/badge";
import { ColorCard, EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { MONTHS } from "@/lib/finance";
import { escapeRegex, limitOf, pageOf, param, skipOf, type SearchParams } from "@/lib/pagination";
import { visibleProjectFilter } from "@/lib/project-access";
import { PROJECT_STATUS, PROJECT_TYPES, partsLine, type ProjectType } from "@/lib/projects";
import { cn, formatDay } from "@/lib/utils";
import { Project } from "@/models/project";

export const metadata = { title: "All projects" };

const TYPE_LABEL: Record<ProjectType, string> = { software: "Software", marketing: "Marketing", both: "Software + marketing" };
const STATUSES = [...Object.entries(PROJECT_STATUS).map(([value, label]) => ({ value: value as string, label: label as string })), { value: "history", label: "In history" }];

export default async function AllProjectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("projects.view");
  const sp = await searchParams;
  const q = param(sp, "q");
  const page = pageOf(sp);
  const type = PROJECT_TYPES.find((t) => t === param(sp, "type")) ?? "";
  const status = STATUSES.find((s) => s.value === param(sp, "status"))?.value ?? "";
  // Everything is shown until a year, a month or dates are chosen. A month with no year means that month of every year.
  const year = /^\d{4}$/.test(param(sp, "year")) ? param(sp, "year") : "";
  const month = /^(0[1-9]|1[0-2])$/.test(param(sp, "month")) ? param(sp, "month") : "";
  const day = (key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(param(sp, key)) ? param(sp, key) : "");
  const [from, to] = [day("from"), day("to")];
  const by = param(sp, "by") === "due" ? "due" : "";
  const field = by ? "dueDate" : "startDate";

  const filter: Record<string, unknown>[] = [await visibleProjectFilter(user)];
  if (from || to) filter.push({ [field]: { $gt: "", ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });
  else if (year || month) filter.push({ [field]: { $regex: `^${year || "\\d{4}"}-${month || "\\d{2}"}` } });
  if (status) filter.push(status === "history" ? { archived: true } : { archived: { $ne: true }, status });
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.push({ $or: [{ name: rx }, { code: rx }, { clientName: rx }] });
  }
  const where = { $and: [...filter, ...(type ? [{ type }] : [])] };

  await connectDb();
  const [rows, total, tally] = await Promise.all([
    Project.find(where).select("code name clientName type status softwareStatus marketingStatus startDate dueDate archived").sort({ [field]: -1, createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Project.countDocuments(where),
    // The cards count every type for the chosen dates, status and search.
    Project.aggregate<{ _id: { type: string; done: boolean }; n: number }>([{ $match: { $and: filter } }, { $group: { _id: { type: "$type", done: { $eq: ["$status", "completed"] } }, n: { $sum: 1 } } }]),
  ]);
  const count = (t: string, done?: boolean) => tally.filter((r) => (!t || r._id.type === t) && (done === undefined || r._id.done === done)).reduce((s, r) => s + r.n, 0);
  const query = { q, type: type as string, status, by, year, month, from, to };
  const hrefFor = (t: string) => {
    const params = new URLSearchParams(Object.entries({ ...query, type: t }).filter(([, v]) => v));
    return `/all-projects${params.size ? `?${params}` : ""}`;
  };
  const cards = [
    { type: "", label: "All projects", tone: 4, icon: <FolderKanban /> },
    { type: "software", label: TYPE_LABEL.software, tone: 0, icon: <Code2 /> },
    { type: "marketing", label: TYPE_LABEL.marketing, tone: 5, icon: <Megaphone /> },
    { type: "both", label: TYPE_LABEL.both, tone: 3, icon: <Layers /> },
  ];
  const period = from || to ? `${from ? formatDay(from) : "the start"} to ${to ? formatDay(to) : "today and later"}` : [month && MONTHS[Number(month) - 1], year].filter(Boolean).join(" ");

  return (
    <>
      <PageHeader title="All projects" subtitle={period ? `Projects ${by ? "due" : "started"} in ${period}.` : "Every project of every team, old and new."}>
        <Link prefetch={false} href="/projects/new" className="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white"><Plus className="h-4 w-4" />New project</Link>
      </PageHeader>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <Link prefetch={false} key={c.label} href={hrefFor(c.type)} aria-current={type === c.type ? "true" : undefined} className={cn("grid rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md", type === c.type && "ring-2 ring-brand-500")}>
            <ColorCard label={c.label} value={count(c.type)} hint={`${count(c.type, true)} completed · ${count(c.type, false)} not completed`} tone={c.tone} icon={c.icon} />
          </Link>
        ))}
      </div>
      <PeriodFilter basePath="/all-projects" year={year} month={month} range={{ from, to }} q={q} searchLabel="Search by project, code or client" extras={[
        { name: "by", label: "By start date", value: by, options: [{ value: "due", label: "By due date" }] },
        { name: "type", label: "All types", value: type, options: PROJECT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] })) },
        { name: "status", label: "All statuses", value: status, options: STATUSES },
      ]} />
      {rows.length === 0 ? <EmptyState title="No projects here" text={period ? `A project shows here only when its ${by ? "due" : "start"} date is filled in. Change the dates, or choose Show everything.` : "Change the filters, or add one with New project."} /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.code}
          numberFrom={skipOf(page)}
          columns={[
            { header: "Project", cell: (r) => <div><Link prefetch={false} href={`/projects/${r.code}`} className="font-semibold text-brand-700 hover:underline">{r.name}</Link><div className="mt-0.5 font-normal text-muted">{r.code}</div></div> },
            { header: "Client", cell: (r) => r.clientName },
            { header: "Type", cell: (r) => TYPE_LABEL[r.type as ProjectType] },
            { header: "Status", cell: (r) => <div><span className="inline-flex gap-1"><Badge tone={r.status === "completed" ? "success" : r.status === "on-hold" ? "warning" : "info"}>{PROJECT_STATUS[r.status as keyof typeof PROJECT_STATUS]}</Badge>{r.archived && <Badge tone="warning">In history</Badge>}</span>{partsLine(r) && <p className="mt-1 text-xs font-normal text-muted">{partsLine(r)}</p>}</div> },
            { header: "Start", cell: (r) => (r.startDate ? formatDay(r.startDate) : "—") },
            { header: "Due", cell: (r) => (r.dueDate ? formatDay(r.dueDate) : "—") },
            ...(user.role === "superadmin" ? [{ header: "Actions", cell: (r: (typeof rows)[number]) => <div className="flex gap-2"><ArchiveProject code={r.code} archived={Boolean(r.archived)} />{r.archived && <DeleteProject code={r.code} name={r.name} />}</div> }] : []),
          ]}
        />
      )}
      <Pagination page={page} total={total} query={query} />
    </>
  );
}
