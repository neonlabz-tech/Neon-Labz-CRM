import { CalendarClock, CircleCheck, Hourglass, TriangleAlert } from "lucide-react";
import { InstallmentsButton } from "@/components/projects/installment-form";
import { SalePaymentButton } from "@/components/sales/sale-payment-form";
import { Badge } from "@/components/ui/badge";
import { ColorCard, EmptyState } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { clientBook, type BookRow } from "@/lib/finance-book";
import { installmentStates, type InstallmentState } from "@/lib/installments";
import { formatMoney, round2 } from "@/lib/money";
import { limitOf, pageOf, param, skipOf, type SearchParams } from "@/lib/pagination";
import { formatDay } from "@/lib/utils";

export const metadata = { title: "Finance · Installments" };

const STATUS = { paid: { tone: "success", label: "Paid" }, late: { tone: "danger", label: "Late" }, part: { tone: "warning", label: "Part paid" }, upcoming: { tone: "info", label: "Upcoming" } } as const;
type Line = InstallmentState & { key: string; client: BookRow; isNext: boolean };

export default async function FinanceInstallmentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAction("finance.view");
  const sp = await searchParams;
  const q = param(sp, "q");
  const show = param(sp, "show");
  const page = pageOf(sp);
  const today = todayISO();
  await connectDb();
  const book = (await clientBook(today)).filter((r) => r.status !== "cancelled" && r.plan && r.plan.price > 0);
  // One entry for each client, also when they bought more than one piece of work.
  const clients = [...new Map(book.map((r) => [r.clientCode, r])).values()];
  const all = clients.flatMap((client): Line[] => {
    const states = installmentStates(client.plan!.items, client.plan!.paid, today);
    const next = states.findIndex((s) => s.left > 0);
    return states.map((s, i) => ({ ...s, key: `${client.clientCode}-${i}`, client, isNext: i === next }));
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const left = (list: Line[]) => round2(list.reduce((s, l) => s + l.left, 0));
  const open = all.filter((l) => l.left > 0);
  const late = open.filter((l) => l.status === "late");
  const cards = [
    { label: "Late", value: left(late), hint: `${late.length} installment${late.length === 1 ? "" : "s"} past the due date`, tone: late.length ? 2 : 3, icon: late.length ? <TriangleAlert /> : <CircleCheck /> },
    { label: "Due this month", value: left(open.filter((l) => l.dueDate.slice(0, 7) === today.slice(0, 7))), hint: "Still to be received this month", tone: 1, icon: <CalendarClock /> },
    { label: "Total still to come", value: left(open), hint: `${open.length} unpaid installment${open.length === 1 ? "" : "s"}`, tone: 0, icon: <Hourglass /> },
  ];

  const word = q.toLowerCase();
  const found = all.filter((l) => (show === "all" || (show === "paid" ? l.left === 0 : show === "late" ? l.status === "late" : l.left > 0)) && (!word || [l.client.name, l.client.clientCode, l.label].some((v) => v.toLowerCase().includes(word))));
  const rows = found.slice(skipOf(page), skipOf(page) + (limitOf(page) || found.length));
  const without = clients.filter((c) => c.plan!.items.length === 0 && c.plan!.paid < c.plan!.price);

  /** The next installment is paid on the client's sale, or on their quotation when sales brought them. */
  const pay = (line: Line) => {
    const mine = book.filter((r) => r.clientCode === line.client.clientCode && r.balance > 0);
    const target = mine.find((r) => r.source === "sale") ?? mine.find((r) => r.waiting === 0);
    return target && <SalePaymentButton labelled lead={target.source === "lead"} id={target.source === "lead" ? target.leadId : target.saleId} code={target.name} balance={target.balance} amount={Math.min(line.left, target.balance)} today={today} />;
  };

  return (
    <>
      <p className="mb-4 text-sm text-muted">Payments fill the installments in date order. Use <b className="text-ink">Add payment</b> when the money arrives; it also goes to Income.</p>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {cards.map((c) => <ColorCard key={c.label} tone={c.tone} label={c.label} value={formatMoney(c.value)} hint={c.hint} icon={c.icon} />)}
      </div>
      <SearchBar q={q} placeholder="Search by client, code or installment" filters={[{ name: "show", label: "Still to pay", value: show, options: [{ value: "late", label: "Late" }, { value: "paid", label: "Paid" }, { value: "all", label: "All installments" }] }]} />
      {rows.length === 0 ? <EmptyState title="No installments here" text="Divide a client's price into installments, or change the filter." /> : (
        <DataTable
          rows={rows}
          rowKey={(l) => l.key}
          compact
          stickyLast
          columns={[
            { header: "Client", cell: (l) => <div><span className="font-semibold">{l.client.name}</span><div className="mt-0.5 font-normal text-muted">{l.client.clientCode}</div></div> },
            { header: "Installment", cell: (l) => l.label },
            { header: "Due date", cell: (l) => formatDay(l.dueDate) },
            { header: "Amount", cell: (l) => formatMoney(l.amount) },
            { header: "Paid", cell: (l) => formatMoney(l.paid) },
            { header: "Left", cell: (l) => (l.left > 0 ? <strong>{formatMoney(l.left)}</strong> : "—") },
            { header: "Status", cell: (l) => <Badge tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Badge> },
            { header: "Actions", cell: (l) => !l.isNext ? "—" : <div className="flex items-center gap-2">{pay(l)}<InstallmentsButton clientCode={l.client.clientCode} clientName={l.client.name} plan={l.client.plan!.items} price={l.client.plan!.price} today={today} /></div> },
          ]}
        />
      )}
      <Pagination page={page} total={found.length} query={{ q, show }} />
      {without.length > 0 && (
        <section className="mt-6 rounded-2xl border border-warning/40 bg-warning-soft p-6">
          <h2 className="flex items-center gap-2 font-semibold text-warning"><CalendarClock className="h-5 w-5" />Clients with a balance and no installments</h2>
          <ul className="mt-4 space-y-3">
            {without.map((c) => (
              <li key={c.clientCode} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm">
                <span className="flex flex-wrap items-center gap-3"><b>{c.name}</b><Badge tone="warning">Balance {formatMoney(round2(c.plan!.price - c.plan!.paid))}</Badge></span>
                <InstallmentsButton clientCode={c.clientCode} clientName={c.name} plan={[]} price={c.plan!.price} today={today} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
