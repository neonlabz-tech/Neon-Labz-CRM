import Link from "next/link";
import { InstallmentsButton } from "@/components/projects/installment-form";
import { SalePaymentButton } from "@/components/sales/sale-payment-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { todayISO } from "@/lib/dates";
import { clientBook } from "@/lib/finance-book";
import { installmentStates } from "@/lib/installments";
import { formatMoney, round2 } from "@/lib/money";
import { formatDay } from "@/lib/utils";
import { Client } from "@/models/client";

const STATUS = { paid: { tone: "success", label: "Paid" }, late: { tone: "danger", label: "Late" }, part: { tone: "warning", label: "Part paid" }, upcoming: { tone: "info", label: "Upcoming" } } as const;

/** The money side of a project: price, paid, balance and the installments. Only for people who can see Finance. */
export async function InstallmentsCard({ clientCode, clientName }: { clientCode: string; clientName: string }) {
  const today = todayISO();
  const [all, client] = await Promise.all([clientBook(today, clientCode), Client.findOne({ code: clientCode }).select("installments").lean()]);
  const book = all.filter((r) => r.status !== "cancelled");
  const add = (field: "price" | "paid" | "waiting") => round2(book.reduce((s, r) => s + r[field], 0));
  const price = add("price");
  const paid = add("paid");
  const waiting = add("waiting");
  const plan = (client?.installments ?? []).map((i) => ({ label: i.label, amount: i.amount, dueDate: i.dueDate }));
  const rows = installmentStates(plan, paid, today);
  const next = rows.find((r) => r.left > 0);
  const planned = round2(plan.reduce((s, p) => s + p.amount, 0));
  const sale = book.find((r) => r.source === "sale" && r.balance > 0);
  const lead = sale ? undefined : book.find((r) => r.source === "lead" && r.balance > 0 && r.waiting === 0);

  return (
    <Card className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Payments</h2>
        {price > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {waiting > 0 && <Link prefetch={false} href="/approvals" className="text-sm font-semibold text-brand-700 hover:underline">Approve {formatMoney(waiting)}</Link>}
            <InstallmentsButton clientCode={clientCode} clientName={clientName} plan={plan} price={price} today={today} />
            {sale && <SalePaymentButton labelled id={sale.saleId} code={clientName} balance={sale.balance} amount={next ? Math.min(next.left, sale.balance) : undefined} today={today} />}
            {lead && <SalePaymentButton labelled lead id={lead.leadId} code={clientName} balance={lead.balance} amount={next ? Math.min(next.left, lead.balance) : undefined} today={today} />}
          </div>
        )}
      </div>
      {price <= 0 ? <p className="text-sm text-muted">No price is saved for this client, so there is nothing to divide into installments.</p> : (
        <>
          <dl className="mb-4 grid grid-cols-3 gap-3 text-sm">
            {([["Price", price], ["Paid", paid], ["Balance", Math.max(0, round2(price - paid))]] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-canvas px-3 py-2.5"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-bold">{formatMoney(value)}</dd></div>
            ))}
          </dl>
          {plan.length > 0 && planned !== price && <p role="alert" className="mb-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">The price changed: the installments add up to {formatMoney(planned)}. Edit them to match.</p>}
          {rows.length === 0 ? <p className="text-sm text-muted">No installments yet. Use Set installments to divide the price into parts with due dates.</p> : (
            <DataTable
              rows={rows.map((r, i) => ({ ...r, key: String(i) }))}
              rowKey={(r) => r.key}
              compact
              columns={[
                { header: "Installment", cell: (r) => <span className="font-semibold">{r.label}</span> },
                { header: "Due date", cell: (r) => formatDay(r.dueDate) },
                { header: "Amount", cell: (r) => formatMoney(r.amount) },
                { header: "Paid", cell: (r) => formatMoney(r.paid) },
                { header: "Left", cell: (r) => (r.left > 0 ? formatMoney(r.left) : "—") },
                { header: "Status", cell: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge> },
              ]}
            />
          )}
        </>
      )}
    </Card>
  );
}
