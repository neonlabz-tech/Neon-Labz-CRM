"use client";

import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogButton } from "@/components/ui/dialog-button";
import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { MAX_INSTALLMENTS, addMonths, splitEvenly, type Installment } from "@/lib/installments";
import { cents, formatMoney } from "@/lib/money";
import { saveInstallmentsAction } from "@/server/installment-actions";

type Row = { key: number; label: string; amount: string; dueDate: string };

export const even = (price: number, count: number, first: string) =>
  splitEvenly(price, count).map((amount, i) => ({ label: count === 1 ? "Full payment" : `Installment ${i + 1}`, amount, dueDate: addMonths(first, i) }));

/** The installment rows, to put inside a form; the server reads them with readPlan. */
export function InstallmentRows({ start, price, today }: { start: Installment[]; price: number; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  const next = useRef(start.length);
  const [initial] = useState<Row[]>(() => start.map((r, key) => ({ key, label: r.label, amount: String(r.amount), dueDate: r.dueDate })));
  const [rows, setRows] = useState(initial);

  // Closing the window without saving resets the form; the rows go back to the saved plan with it.
  useEffect(() => {
    const form = box.current?.closest("form");
    const back = () => setRows(initial);
    form?.addEventListener("reset", back);
    return () => form?.removeEventListener("reset", back);
  }, [initial]);

  const fresh = (list: Installment[]) => list.map((r) => ({ key: next.current++, label: r.label, amount: String(r.amount), dueDate: r.dueDate }));
  const change = (key: number, part: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const left = cents(price) - rows.reduce((s, r) => s + cents(Number(r.amount)), 0);

  return (
    <div ref={box} className="space-y-4">
      <input type="hidden" name="count" value={rows.length} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Split equally:</span>
        {[2, 3, 4].map((n) => <Button key={n} size="sm" variant="outline" onClick={() => setRows(fresh(even(price, n, rows[0]?.dueDate || today)))}>{n} parts</Button>)}
      </div>
      {rows.map((r, i) => (
        <div key={r.key} className="grid grid-cols-2 items-end gap-3 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <div className="max-sm:col-span-2"><Field label="Name" id={`${uid}label_${r.key}`} name={`label_${i}`} value={r.label} maxLength={60} onChange={(e) => change(r.key, { label: e.target.value })} /></div>
          <Field label="Amount (LKR)" required id={`${uid}amount_${r.key}`} name={`amount_${i}`} type="number" min="0.01" step="0.01" value={r.amount} onChange={(e) => change(r.key, { amount: e.target.value })} />
          <Field label="Due date" required id={`${uid}due_${r.key}`} name={`due_${i}`} type="date" value={r.dueDate} onChange={(e) => change(r.key, { dueDate: e.target.value })} />
          <Button size="iconSm" variant="outline" className="mb-1 text-danger" title="Remove" aria-label={`Remove ${r.label}`} disabled={rows.length === 1} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button size="sm" variant="outline" disabled={rows.length >= MAX_INSTALLMENTS} onClick={() => setRows((all) => [...all, ...fresh([{ label: `Installment ${all.length + 1}`, amount: Math.max(0, left) / 100, dueDate: addMonths(all.at(-1)?.dueDate || today, 1) }])])}><Plus className="h-4 w-4" />Add installment</Button>
        <p className={`text-sm font-semibold ${left === 0 ? "text-success" : "text-danger"}`} role="status">
          {left === 0 ? `Adds up to the price, ${formatMoney(price)}` : left > 0 ? `${formatMoney(left / 100)} still to divide` : `${formatMoney(-left / 100)} more than the price`}
        </p>
      </div>
    </div>
  );
}

/** "Set installments" / "Edit installments": divides the project price into parts with due dates. */
export function InstallmentsButton({ clientCode, clientName, plan, price, today }: { clientCode: string; clientName: string; plan: Installment[]; price: number; today: string }) {
  const has = plan.length > 0;
  return (
    <DialogButton label={has ? "Edit installments" : "Set installments"} title="Installments" subtitle={`${clientName} · price ${formatMoney(price)}`} variant={has ? "outline" : "primary"} headerIcon={<CalendarClock className="h-5 w-5" />}>
      <ActionForm action={saveInstallmentsAction} submit="Save installments">
        <input type="hidden" name="clientCode" value={clientCode} />
        <InstallmentRows key={JSON.stringify([plan, price])} start={has ? plan : even(price, 2, today)} price={price} today={today} />
      </ActionForm>
    </DialogButton>
  );
}
