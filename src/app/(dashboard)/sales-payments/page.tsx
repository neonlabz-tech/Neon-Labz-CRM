import { CheckCircle2, Clock, Eye } from "lucide-react";
import { SlipView } from "@/components/sales/payment-review";
import { Badge } from "@/components/ui/badge";
import { ColorCard, EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { DialogButton } from "@/components/ui/dialog-button";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { PdfLink } from "@/components/ui/pdf-link";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { TEAM_LOGIN } from "@/lib/own";
import { escapeRegex, limitOf, pageOf, param, skipOf, type SearchParams } from "@/lib/pagination";
import { dayRange, readRange } from "@/lib/sales-range";
import { Invoice } from "@/models/invoice";
import { Payment } from "@/models/payment";
import { User } from "@/models/user";

export const metadata = { title: "Team payments" };

const label = { pending: "Waiting for approval", confirmed: "Approved", cancelled: "Rejected" } as const;
const tone = { pending: "warning", confirmed: "success", cancelled: "danger" } as const;

const times = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

/** Every payment of the sales team, to look at only. The Super Admin approves them under Approvals. */
export default async function TeamPaymentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAction("payments.team");
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const page = pageOf(sp);
  const range = readRange(sp);
  const days = dayRange(range);

  await connectDb();
  const sellers = await User.find({ role: "sales" }).select("username fullName").sort({ username: 1 }).lean();
  const nameOf = new Map(sellers.map((u) => [u.username, u.fullName || u.username]));
  const scope: Record<string, unknown> = { owner: nameOf.has(range.seller) ? range.seller : TEAM_LOGIN, ...(days ? { date: days } : {}) };
  const filter: Record<string, unknown> = { ...scope };
  if (status in label) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    const byReceipt = await Invoice.find({ salesOwner: TEAM_LOGIN, receiptNo: rx }).select("paymentId").limit(200).lean();
    filter.$or = [{ clientName: rx }, { saleCode: rx }, { clientCode: rx }, { _id: { $in: byReceipt.map((i) => i.paymentId) } }];
  }
  const [rows, total, sums] = await Promise.all([
    Payment.find(filter).select("saleCode owner clientName clientCode amount date type status method transactionId proofUrl").sort({ date: -1, createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Payment.countDocuments(filter),
    Payment.aggregate<{ _id: string; n: number; count: number }>([{ $match: scope }, { $group: { _id: "$status", n: { $sum: "$amount" }, count: { $sum: 1 } } }]),
  ]);
  const invoices = await Invoice.find({ paymentId: { $in: rows.map((r) => r._id) } }).select("paymentId receiptNo").lean();
  const receipt = new Map(invoices.map((i) => [String(i.paymentId), { no: i.receiptNo, id: String(i._id) }]));
  const sumOf = (key: string) => sums.find((s) => s._id === key) ?? { n: 0, count: 0 };

  return (
    <>
      <PageHeader title="Payments" subtitle="What the sales team's clients paid. The Super Admin approves each payment." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <ColorCard tone={3} label="Approved" value={formatMoney(sumOf("confirmed").n)} hint={times(sumOf("confirmed").count)} icon={<CheckCircle2 className="h-5 w-5" />} />
        <ColorCard tone={2} label="Waiting for approval" value={formatMoney(sumOf("pending").n)} hint={times(sumOf("pending").count)} icon={<Clock className="h-5 w-5" />} />
      </div>
      <SearchBar q={q} placeholder="Search by client, receipt or sale ID" range={range} filters={[{ name: "status", label: "All statuses", value: status, options: Object.entries(label).map(([value, text]) => ({ value, label: text })) }, { name: "seller", label: "All salespeople", value: range.seller, options: [...nameOf].map(([value, name]) => ({ value, label: name })) }]} />
      {rows.length === 0 ? (
        <EmptyState title="No payments found" text="Payments show here once a salesperson records them." />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          numberFrom={skipOf(page)}
          columns={[
            { header: "Client", cell: (r) => <span>{r.clientName} <span className="font-normal text-muted">· {r.clientCode}</span></span> },
            { header: "Salesperson", cell: (r) => nameOf.get(r.owner) ?? r.owner },
            { header: "Amount", cell: (r) => <span className="font-semibold">{formatMoney(r.amount)}</span> },
            { header: "Date", cell: (r) => r.date },
            { header: "Type", cell: (r) => r.type },
            { header: "Status", cell: (r) => <Badge tone={tone[r.status]}>{label[r.status]}</Badge> },
            { header: "Details", cell: (r) => (
              <DialogButton label="View payment" title={`${r.clientName} · ${r.saleCode}`} subtitle={`${formatMoney(r.amount)} · ${r.date}`} icon={<Eye />}>
                <dl className="mb-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {([["Receipt", receipt.get(String(r._id))?.no ?? "—"], ["Payment type", r.type], ["Method", r.method || "—"], ["Transaction no.", r.transactionId || "—"], ["Status", label[r.status]]] as const).map(([k, v]) => (
                    <div key={k} className="border-b border-line pb-2"><dt className="text-xs text-muted">{k}</dt><dd className="text-sm font-semibold">{v}</dd></div>
                  ))}
                </dl>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">Receipt / slip</h3>
                <SlipView url={r.proofUrl || undefined} />
              </DialogButton>
            ) },
            { header: "Receipt PDF", cell: (r) => (receipt.has(String(r._id)) && r.status === "confirmed" ? <PdfLink kind="receipt" id={receipt.get(String(r._id))!.id} /> : "—") },
          ]}
        />
      )}
      <Pagination page={page} total={total} query={{ q, status, from: range.from, to: range.to, seller: range.seller }} />
    </>
  );
}
