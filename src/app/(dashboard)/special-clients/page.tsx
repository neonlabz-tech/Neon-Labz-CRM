import { EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { AddAnyClientButton } from "@/components/clients/add-any-client";
import { AddClientButton, ClientActions } from "@/components/special/row-actions";
import { requireAction } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { clientBook } from "@/lib/finance-book";
import { can } from "@/lib/permissions";
import { peopleAccounts } from "@/lib/project-access";
import { escapeRegex, pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { Package } from "@/models/package";
import { SPECIAL_TYPES, SpecialClient, SpecialDoc } from "@/models/special";

export const metadata = { title: "Special Clients" };

export default async function SpecialClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("special.manage");
  const sp = await searchParams;
  const q = param(sp, "q");
  const type = param(sp, "type");
  const page = pageOf(sp);
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  const filter: Record<string, unknown> = { moved: { $ne: true }, ...(rx ? { $or: [{ name: rx }, { code: rx }, { contact: rx }, { email: rx }] } : {}), ...(SPECIAL_TYPES.includes(type as never) ? { type } : {}) };

  await connectDb();
  // The freelancers a client can be sent to one by one.
  const freelancers = (await peopleAccounts("OTHER")).map((a) => ({ username: a.username.slice("OTHER_".length), label: a.label }));
  const [rows, total] = await Promise.all([
    SpecialClient.find(filter).sort({ createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    SpecialClient.countDocuments(filter),
  ]);
  const packages = can(user.role, "payments.approve") ? (await Package.find({ status: "active" }).select("name category").sort({ name: 1 }).limit(200).lean()).map((p) => ({ name: p.name, category: p.category })) : undefined;
  const today = todayISO();
  const converted = packages ? (await clientBook(today)).filter((r) => r.noPrice && r.leadId && r.status !== "cancelled").map((r) => r.name) : [];
  const counts = await SpecialDoc.aggregate<{ _id: string; n: number }>([{ $match: { clientId: { $in: rows.map((r) => String(r._id)) } } }, { $group: { _id: "$clientId", n: { $sum: 1 } } }]);
  const docs = new Map(counts.map((c) => [c._id, c.n]));

  return (
    <>
      <PageHeader title="Special Clients" subtitle="Free or sponsored work, such as influencers and schools. No payments are tracked here. Use Send to give one to the PM or MD, who then start the project from Clients. Use Move to Clients for one that pays.">
        {packages ? <AddAnyClientButton start="special" today={today} packages={packages} converted={converted} /> : <AddClientButton />}
      </PageHeader>
      <SearchBar q={q} placeholder="Search by name, code, contact or email" filters={[{ name: "type", label: "All types", value: type, options: SPECIAL_TYPES.map((t) => ({ value: t, label: t })) }]} />
      {rows.length === 0 ? <EmptyState title="No special clients yet" text="Add an influencer, a school or any client you handle directly." /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          numberFrom={skipOf(page)}
          columns={[
            { header: "Client", cell: (r) => <span>{r.name} <span className="font-normal text-muted">· {r.code}</span></span> },
            { header: "Type", cell: (r) => <Badge tone={r.type === "Influencer" ? "info" : r.type === "School" ? "success" : "brand"}>{r.type}</Badge> },
            { header: "Contact", cell: (r) => r.contact || "—" },
            { header: "Phone", cell: (r) => r.phone || "—" },
            { header: "Email", cell: (r) => r.email || "—" },
            { header: "Documents", cell: (r) => docs.get(String(r._id)) ?? 0 },
            { header: "Sent to", cell: (r) => ((r.sentTo ?? []).length ? <span className="flex gap-1">{(r.sentTo ?? []).map((role) => <Badge key={role} tone="info">{role === "pm" ? "PM" : role === "lead" ? "Lead" : role === "other" ? "Other" : role.startsWith("fl:") ? role.slice(3) : "MD"}</Badge>)}</span> : "—") },
            { header: "Actions", cell: (r) => <ClientActions client={{ id: String(r._id), name: r.name, type: r.type, contact: r.contact, phone: r.phone, email: r.email, address: r.address }} sentTo={r.sentTo ?? []} freelancers={freelancers} packages={packages} today={today} /> },
          ]}
        />
      )}
      <Pagination page={page} total={total} query={{ q, type }} />
    </>
  );
}
