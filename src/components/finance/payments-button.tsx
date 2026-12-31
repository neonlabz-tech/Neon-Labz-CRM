"use client";

import { Trash2, Wallet } from "lucide-react";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import type { BookPayment } from "@/lib/finance-book";
import { formatMoney } from "@/lib/money";
import { formatDay } from "@/lib/utils";
import { removePaymentAction } from "@/server/remove-payment-action";

/** The paid amount of a client: opens the list of payments, where one saved by mistake can be removed. */
export function PaymentsButton({ name, paid, payments, source }: { name: string; paid: number; payments: BookPayment[]; source: "sale" | "lead" }) {
  return (
    <DialogButton label={`Payments of ${name}`} title="Payments received" subtitle={`${name} · ${formatMoney(paid)} paid`} headerIcon={<Wallet className="h-5 w-5" />} trigger={<>{formatMoney(paid)}<span className="block text-xs font-normal underline">View or remove</span></>}>
      <ul className="divide-y divide-line whitespace-normal text-sm font-normal">
        {payments.map((p) => (
          <li key={`${p.id}-${p.receiptNo}`} className="flex items-center justify-between gap-3 py-3">
            <div><p className="font-semibold">{formatMoney(p.amount)}</p><p className="mt-0.5 text-xs text-muted">{[formatDay(p.date), p.method, p.reference, p.receiptNo].filter(Boolean).join(" · ")}</p></div>
            <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Remove payment" title={`Remove ${formatMoney(p.amount)}?`} text="Only for a payment saved by mistake. It leaves Income and the client's balance goes up again. This cannot be undone." confirmLabel="Remove payment" run={() => removePaymentAction(source, p.id, p.receiptNo)} />
          </li>
        ))}
      </ul>
    </DialogButton>
  );
}
