"use client";

import { Ban, Pencil, RotateCcw, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { InstallmentRows, even } from "@/components/projects/installment-form";
import { GoesToField } from "@/components/sales/goes-to-field";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { Field, SelectField } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { MultiSuggestField, SuggestField } from "@/components/ui/suggest";
import { cancelLeadClientAction, saveExpectedClientAction, setManualSaleStatusAction, startLeadEarlyAction } from "@/server/manual-sale-actions";

type Packages = { name: string; category: string }[];
type Values = { id?: string; leadId?: string; business: string; service: string; amount: string; expectedMonth: string; goesTo: string };

/** The price and how it will be paid: in one payment, or in installments with their own dates. */
function PriceFields({ amount, month, today }: { amount: string; month: string; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [price, setPrice] = useState(Number(amount) || 0);
  const [parts, setParts] = useState(false);
  // Closing the window without saving empties the form, so this goes back with it.
  useEffect(() => {
    const form = box.current?.closest("form");
    const back = () => { setPrice(Number(amount) || 0); setParts(false); };
    form?.addEventListener("reset", back);
    return () => form?.removeEventListener("reset", back);
  }, [amount]);
  return (
    <>
      <div ref={box}><Field label="Project price (LKR)" required name="amount" type="number" min="1" step="0.01" defaultValue={amount} onChange={(e) => setPrice(Number(e.target.value) || 0)} /></div>
      <SelectField label="How will they pay?" name="pay" onChange={(e) => setParts(e.target.value === "installments")}>
        <option value="once">One payment</option>
        <option value="installments">In installments</option>
      </SelectField>
      {!parts ? <Field label="Payment expected in" required name="expectedMonth" type="month" defaultValue={month} /> : (
        <div className="rounded-2xl bg-canvas p-4 sm:col-span-2">
          <input type="hidden" name="expectedMonth" value={month} />
          {price > 0 ? <InstallmentRows key={price} start={even(price, 2, today)} price={price} today={today} /> : <p className="text-sm text-muted">Enter the project price first. Then divide it into installments here.</p>}
        </div>
      )}
    </>
  );
}

export function ExpectedForm({ values, packages, converted = [], today }: { today: string; values: Values; packages: Packages; /** Converted leads with no price, offered while typing the name. */ converted?: string[] }) {
  return (
    <ActionForm action={saveExpectedClientAction} submit={values.id ? "Save client" : values.leadId ? "Save price" : "Add client"} resetOnSuccess={!values.id && !values.leadId} className="grid gap-4 sm:grid-cols-2">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.leadId && <input type="hidden" name="leadId" value={values.leadId} />}
      {values.id || values.leadId
        ? <Field label="Client name" required name="business" defaultValue={values.business} maxLength={160} readOnly={Boolean(values.leadId)} className={values.leadId ? "bg-canvas text-muted" : undefined} />
        : <SuggestField label="Client name" required name="business" options={converted} openOnFocus placeholder={converted.length ? "Pick a converted client, or type a new name" : "e.g. BookCeylon.lk"} maxLength={160} />}
      <MultiSuggestField label="Service or package" required name="service" options={packages.map((p) => p.name)} placeholder="Pick, or type and press Enter" defaultValue={values.service} />
      {values.id ? (
        <>
          <Field label="Project price (LKR)" required name="amount" type="number" min="1" step="0.01" defaultValue={values.amount} />
          <Field label="First payment expected in" required name="expectedMonth" type="month" defaultValue={values.expectedMonth} />
        </>
      ) : <PriceFields amount={values.amount} month={values.expectedMonth} today={today} />}
      <GoesToField defaultValue={values.goesTo} defaultOwner="" categories={Object.fromEntries(packages.map((p) => [p.name.toLowerCase(), p.category]))} />
      {!values.id && !values.leadId && (
        <>
          <Field label="Main person" name="contactName" maxLength={120} placeholder="Needed for a new client" />
          <Field label="Main person title" name="contactTitle" maxLength={120} placeholder="Owner, manager" />
          <Field label="Contact number" name="phone" type="tel" inputMode="tel" placeholder="077-123-4567 or +1 416-555-0123" />
          <Field label="Email" name="email" type="email" />
          <div className="sm:col-span-2"><Field label="Address" name="address" maxLength={300} /></div>
          {converted.length > 0 && <p className="text-xs text-muted sm:col-span-2">Picked a converted client? Leave these empty: the details come from the lead.</p>}
        </>
      )}
      <p className="self-end text-xs text-muted sm:col-span-2">The client is saved as <b>Not paid yet</b>. The project can start now, and the status changes by itself as payments are added.</p>
    </ActionForm>
  );
}

export function AddClientButton({ today, packages, converted = [] }: { today: string; packages: Packages; converted?: string[] }) {
  return (
    <DialogButton label="Add client" title="Add client" subtitle="For a client who has not paid yet" headerIcon={<UserPlus className="h-5 w-5" />} triggerClass="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white" trigger={<><UserPlus className="h-4 w-4" />Add client</>}>
      <ExpectedForm today={today} packages={packages} converted={converted} values={{ business: "", service: "", amount: "", expectedMonth: today.slice(0, 7), goesTo: "project" }} />
    </DialogButton>
  );
}

/** What can be done with a client in Finance, besides adding a payment. */
export function BookActions({ row, packages, today }: {
  row: { name: string; status: string; paid: number; waiting: number; canStart: boolean; noPrice: boolean; source: string; saleId: string; leadId: string; service: string; price: number; expectedMonth: string; goesTo: string };
  packages: Packages; today: string;
}) {
  const sale = row.source === "sale";
  const start = () => (sale ? setManualSaleStatusAction(row.saleId, "expected") : startLeadEarlyAction(row.leadId));
  if (row.status === "cancelled") return <ConfirmButton variant="outline" icon={<RotateCcw className="h-4 w-4" />} label="Bring back" title={`Bring back ${row.name}?`} text="The client shows as Not paid yet again and a project can start." confirmLabel="Bring back" run={start} />;
  return (
    <>
      {row.noPrice && (
        <DialogButton label="Set price" title={`Set the price for ${row.name}`} subtitle="This client has no price yet" variant="primary" headerIcon={<Pencil className="h-5 w-5" />}>
          <ExpectedForm today={today} packages={packages} values={{ ...(sale ? { id: row.saleId } : { leadId: row.leadId }), business: row.name, service: row.service, amount: "", expectedMonth: today.slice(0, 7), goesTo: row.goesTo }} />
        </DialogButton>
      )}
      {!row.canStart && <ConfirmButton variant="outline" label="Let project start" title={`Let the project for ${row.name} start?`} text="The client has not paid yet. A project can then be started from Clients." confirmLabel="Let it start" run={start} />}
      {row.status === "expected" && row.canStart && sale && !row.noPrice && (
        <DialogButton label="Edit client" title={`Edit ${row.name}`} subtitle="Not paid yet" icon={<Pencil />} headerIcon={<Pencil className="h-5 w-5" />}>
          <ExpectedForm today={today} packages={packages} values={{ id: row.saleId, business: row.name, service: row.service, amount: String(row.price), expectedMonth: row.expectedMonth || today.slice(0, 7), goesTo: row.goesTo === "own" ? "project" : row.goesTo }} />
        </DialogButton>
      )}
      {row.status === "expected" && row.canStart && row.waiting === 0 && <ConfirmButton icon={<Ban className="h-4 w-4" />} label="Cancel client" title={`Cancel ${row.name}?`} text="Use this when the client does not go ahead. The price is no longer counted as money to come. A project already started stays in Projects." confirmLabel="Cancel client" run={() => (sale ? setManualSaleStatusAction(row.saleId, "rejected") : cancelLeadClientAction(row.leadId))} />}
    </>
  );
}
