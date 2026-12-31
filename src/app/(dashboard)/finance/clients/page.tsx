import Link from "next/link";
import { AddClientButton, BookActions } from "@/components/finance/expected-client";
import { PaymentsButton } from "@/components/finance/payments-button";
import { InstallmentsButton } from "@/components/projects/installment-form";
import { SalePaymentButton } from "@/components/sales/sale-payment-form";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { addMissingLeadClients } from "@/lib/lead-client";
import { clientBook, type BookRow } from "@/lib/finance-book";
import { formatMoney } from "@/lib/money";
import { limitOf, pageOf, param, skipOf, type SearchParams } from "@/lib/pagination";
import { payStatus } from "@/lib/pay-status";
import { Package } from "@/models/package";

export const metadata = { title: "Finance · Clients" };

const SHOW = [
  { value: "expected", label: "Not paid yet", test: (r: BookRow) => r.status !== "cancelled" && r.paid === 0 },
  { value: "owing", label: "Part paid", test: (r: BookRow) => r.status !== "cancelled" && r.paid > 0 && r.balance > 0 },
  { value: "paid", label: "Fully paid", test: (r: BookRow) => r.status !== "cancelled" && r.paid > 0 && r.balance === 0 },
  { value: "cancelled", label: "Cancelled", test: (r: BookRow) => r.status === "cancelled" },
] as const;

export default async function FinanceClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAction("finance.view");
  const sp = await searchParams;
  const q = param(sp, "q");
  const show = param(sp, "show");
  const page = pageOf(sp);
  const today = todayISO();
  await connectDb();
  await addMissingLeadClients();
  const [book, packageList] = await Promise.all([clientBook(today), Package.find({ status: "active" }).select("name category").sort({ name: 1 }).limit(200).lean()]);
  const packages = packageList.map((p) => ({ name: p.name, category: p.category }));
  const word = q.toLowerCase();
  const chosen = SHOW.find((s) => s.value === show);
  const found = book.filter((r) => (!chosen || chosen.test(r)) && (!word || [r.name, r.clientCode, r.service, r.saleCode, r.leadId].some((v) => v.toLowerCase().includes(word))));
  const rows = found.slice(skipOf(page), skipOf(page) + (limitOf(page) || found.length));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">The status follows the payments: <b className="text-ink">Not paid yet</b>, <b className="text-ink">Part paid</b>, then <b className="text-ink">Fully paid</b>.</p>
        <AddClientButton today={today} packages={packages} converted={book.filter((r) => r.noPrice && r.leadId && r.status !== "cancelled").map((r) => r.name)} />
      </div>
      <SearchBar q={q} placeholder="Search by client, code or service" filters={[{ name: "show", label: "All clients", value: show, options: SHOW.map(({ value, label }) => ({ value, label })) }]} />
      {rows.length === 0 ? <EmptyState title="No clients here" text="Add a client you expect, or change the filter." /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.key}
          numberFrom={skipOf(page)}
          compact
          stickyLast
          columns={[
            { header: "Client", cell: (r) => <div><span className="font-semibold">{r.name}</span><div className="mt-0.5 max-w-60 truncate font-normal text-muted">{[r.clientCode, r.service].filter(Boolean).join(" · ")}</div></div> },
            { header: "Status", cell: (r) => { const s = payStatus({ cancelled: r.status === "cancelled", price: r.price, paid: r.paid }); return <Badge tone={s.tone}>{s.label}</Badge>; } },
            { header: "Price", cell: (r) => r.noPrice ? <Badge tone="warning">No price yet</Badge> : formatMoney(r.price) },
            { header: "Paid", cell: (r) => r.payments.length > 0 ? <PaymentsButton name={r.name} paid={r.paid} payments={r.payments} source={r.source} /> : formatMoney(r.paid) },
            { header: "Balance", cell: (r) => r.status === "cancelled" || r.noPrice ? "—" : r.balance > 0 ? <strong>{formatMoney(r.balance)}</strong> : formatMoney(0) },
            { header: "Actions", cell: (r) => (
              <div className="flex items-center gap-2">
                {r.waiting > 0 && <Link prefetch={false} href="/approvals" className="font-semibold text-brand-700 hover:underline">Approve {formatMoney(r.waiting)}</Link>}
                {r.source === "sale" && r.status !== "cancelled" && r.balance > 0 && <SalePaymentButton labelled id={r.saleId} code={r.name} balance={r.balance} amount={r.next ? Math.min(r.next.left, r.balance) : undefined} today={today} />}
                {r.source === "lead" && r.status !== "cancelled" && r.balance > 0 && r.waiting === 0 && <SalePaymentButton labelled lead id={r.leadId} code={r.name} balance={r.balance} amount={r.next ? Math.min(r.next.left, r.balance) : undefined} today={today} />}
                {r.plan && r.plan.price > 0 && (r.balance > 0 || r.plan.items.length > 0) && <InstallmentsButton clientCode={r.clientCode} clientName={r.name} plan={r.plan.items} price={r.plan.price} today={today} />}
                <BookActions row={r} packages={packages} today={today} />
              </div>
            ) },
          ]}
        />
      )}
      <Pagination page={page} total={found.length} query={{ q, show }} />
    </>
  );
}
