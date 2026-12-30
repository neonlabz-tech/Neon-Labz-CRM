"use client";

import { useState } from "react";
import { ArrowRightLeft, FilePlus, Pencil, Plus, Send, Trash2, UserPlus } from "lucide-react";
import { InfoForm } from "@/components/marketing/info-form";
import { ProposalForm } from "@/components/reports/proposal-form";
import { SrsForm } from "@/components/reports/forms";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { ActionForm } from "@/components/ui/form";
import { Field, SelectField } from "@/components/ui/field";
import { MultiSuggestField } from "@/components/ui/suggest";
import { GoesToField } from "@/components/sales/goes-to-field";
import { moveSpecialClientAction } from "@/server/manual-sale-actions";
import { PdfLink } from "@/components/ui/pdf-link";
import { clearSpecialInfoAction, deleteSpecialClientAction, deleteSpecialDocAction, saveSpecialInfoAction, saveSpecialProposalAction, saveSpecialSrsAction, sendSpecialClientAction, unsendSpecialClientAction } from "@/server/special-actions";
import { ClientForm, QuoteForm, type ClientDefaults, type ClientOption, type QuoteDefaults } from "./forms";

type PackageOption = { id: string; name: string; price: number; scope: string; fullScope: string; hasSummary: boolean };
type Row = Record<string, string>;

const trigger = (label: string) => (
  <span className="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-sm hover:brightness-110"><Plus className="h-4 w-4" />{label}</span>
);
const edit = <Pencil className="h-4 w-4" />;
const bin = <Trash2 className="h-4 w-4" />;

/** The "who is it for" choice that stands in for the project choice of the project-report forms. */
function ClientPick({ clients, value }: { clients: ClientOption[]; value: string }) {
  return (
    <SelectField label="Client" required name="clientId" defaultValue={value}>
      <option value="" disabled>Choose a client</option>
      {clients.map((client) => <option key={client.id} value={client.id}>{client.name} · {client.code}</option>)}
    </SelectField>
  );
}

/* ---------- Clients ---------- */

export function AddClientButton() {
  return (
    <DialogButton label="Add client" title="Add special client" subtitle="An influencer, a school or any client you handle directly" headerIcon={<UserPlus className="h-5 w-5" />} trigger={trigger("Add client")}>
      <ClientForm />
    </DialogButton>
  );
}

/** The Super Admin picks the PM, the MD or both; they are notified and start the project from Clients. */
const RECIPIENT = { pm: "PM", marketing: "MD", lead: "Team lead", other: "Other (all freelancers)" } as Record<string, string>;

type Freelancer = { username: string; label: string };

function SendButton({ id, name, sentTo, freelancers }: { id: string; name: string; sentTo: string[]; freelancers: Freelancer[] }) {
  const icon = <Send className="h-4 w-4" />;
  const [target, setTarget] = useState("");
  const takeBack = ["pm", "marketing", "lead", "other", ...freelancers.map((f) => `fl:${f.username}`)];
  const nameOf = (r: string) => RECIPIENT[r] ?? (r.startsWith("fl:") ? (freelancers.find((f) => f.username === r.slice(3))?.label ?? r.slice(3)) : r);
  return (
    <DialogButton label="Send to PM / MD" title="Send or take back" subtitle={name} icon={icon} headerIcon={<Send className="h-5 w-5" />}>
      <ActionForm action={sendSpecialClientAction} submit="Send" className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <SelectField label="Goes to" name="target" required value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="" disabled>Choose who gets it</option>
          <option value="pm">PM (software work)</option>
          <option value="marketing">MD (marketing work)</option>
          <option value="both">PM and MD</option>
          <option value="lead">Team lead</option>
          <option value="other">Other (all freelancers)</option>
          <option value="freelancers">Specific freelancer(s)</option>
        </SelectField>
        {target === "freelancers" && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Which freelancers?</legend>
            {freelancers.length === 0 ? <p className="text-xs text-muted">No freelancers yet. Add people to an Other department first.</p> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {freelancers.map((f) => (
                  <label key={f.username} className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm"><input type="checkbox" name="people" value={f.username} />{f.label}</label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        <p className="text-xs text-muted">The PM and MD get a notification and the client appears in their Clients list, where they start the project and add milestones as usual. The team lead and the Other team are only notified; they join the project when the PM or you add them to its team. Sending again adds more people; it never takes anyone away.</p>
      </ActionForm>
      {sentTo.length > 0 && (
        <ActionForm action={unsendSpecialClientAction} submit="Take back" className="mt-5 space-y-3 border-t border-line pt-4">
          <input type="hidden" name="id" value={id} />
          <SelectField label="Sent by mistake? Take it back from" name="target" required defaultValue="">
            <option value="" disabled>Choose who to remove</option>
            {/* Every place it can be taken back from; the ones that do not have it now are greyed out. */}
            {takeBack.map((r) => <option key={r} value={r} disabled={!sentTo.includes(r)}>{nameOf(r)}{sentTo.includes(r) ? " · has it" : " · not sent"}</option>)}
          </SelectField>
          <p className="text-xs text-muted">Nobody is notified. The client stays in the PM and MD Clients list; only who it is marked for changes.</p>
        </ActionForm>
      )}
    </DialogButton>
  );
}

type MovePackages = { name: string; category: string }[];

/** A client who is not special after all: moved to the normal Clients and Finance. The budget and the old dates can wait. */
export function MoveButton({ id, name, packages, today, goesTo = "project" }: { goesTo?: "project" | "marketing" | "both"; id: string; name: string; packages: MovePackages; today: string }) {
  return (
    <DialogButton label="Move to Clients" title="Move to Clients" subtitle={name} variant="primary" headerIcon={<ArrowRightLeft className="h-5 w-5" />}>
      <ActionForm action={moveSpecialClientAction} submit="Move to Clients" className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={id} />
        <p className="rounded-xl bg-canvas px-4 py-3 text-sm sm:col-span-2">You can click <b>Move to Clients</b> now and fill in the rest later, or enter the budget and old dates here.</p>
        <MultiSuggestField label="Service or package" name="service" options={packages.map((p) => p.name)} placeholder="Pick, or type and press Enter" />
        <Field label="Project budget (LKR)" name="amount" type="number" min="0" step="0.01" />
        <Field label="Date agreed (old date)" name="date" type="date" max={today} />
        <GoesToField defaultValue={goesTo} defaultOwner="" categories={Object.fromEntries(packages.map((p) => [p.name.toLowerCase(), p.category]))} />
        <Field label="Already paid (LKR)" required name="paid" type="number" min="0" step="0.01" defaultValue="0" />
        <Field label="Paid on" name="paidDate" type="date" max={today} />
        <p className="text-xs text-muted sm:col-span-2">Paid money counts as income on the date you enter. If it came in several payments, enter the first one here and add the others with Add payment in Finance, Clients. Documents and projects are kept.</p>
      </ActionForm>
    </DialogButton>
  );
}

export function ClientActions({ client, sentTo = [], freelancers = [], packages, today }: { client: ClientDefaults & { id: string }; sentTo?: string[]; freelancers?: Freelancer[]; /** Left out for people who do not handle payments. */ packages?: MovePackages; today: string }) {
  return (
    <div className="flex gap-2">
      {packages && <MoveButton id={client.id} name={client.name ?? ""} packages={packages} today={today} goesTo={sentTo.includes("marketing") ? (sentTo.includes("pm") ? "both" : "marketing") : "project"} />}
      <SendButton id={client.id} name={client.name ?? ""} sentTo={sentTo} freelancers={freelancers} />
      <DialogButton label="Edit" title="Edit client" subtitle={client.name} icon={edit} headerIcon={edit}><ClientForm defaults={client} /></DialogButton>
      <ConfirmButton icon={bin} label="Delete" title="Delete this client?" text="Its quotations, proposals, SRS documents and info are deleted with it, and it leaves All clients. A project already started is kept. This cannot be undone." confirmLabel="Delete" run={() => deleteSpecialClientAction(client.id)} />
    </div>
  );
}

/* ---------- Client info (the marketing client-info form) ---------- */

type Social = Record<string, { username: string; pageLink: string; hasPassword: boolean }>;

export function AddInfoButton({ clients }: { clients: ClientOption[] }) {
  return (
    <DialogButton label="Add client info" title="Add client info" subtitle="Brand details and social accounts" headerIcon={<Plus className="h-5 w-5" />} wide trigger={trigger("Add client info")}>
      <InfoForm clients={clients.map((c) => ({ code: c.id, name: c.name, label: `${c.name} · ${c.code}` }))} clientCode="" lockClient={false} values={{}} social={{}} action={saveSpecialInfoAction} showLogo={false} />
    </DialogButton>
  );
}

export function InfoActions({ id, name, values, social }: { id: string; name: string; values: Row; social: Social }) {
  return (
    <div className="flex gap-2">
      <PdfLink kind="spinfo" id={id} />
      <DialogButton label="Edit" title="Edit client info" subtitle={name} icon={edit} headerIcon={edit} wide>
        <InfoForm clients={[{ code: id, name }]} clientCode={id} lockClient values={values} social={social} action={saveSpecialInfoAction} showLogo={false} />
      </DialogButton>
      <ConfirmButton icon={bin} label="Remove info" title="Remove this client info?" text="The brand details and social accounts of this client are cleared. The client and its documents stay." confirmLabel="Remove" run={() => clearSpecialInfoAction(id)} />
    </div>
  );
}

/* ---------- Quotations ---------- */

export function AddQuoteButton({ clients, packages, defaults }: { clients: ClientOption[]; packages: PackageOption[]; defaults: QuoteDefaults }) {
  return (
    <DialogButton label="New quotation" title="New quotation" subtitle="For a special client" headerIcon={<FilePlus className="h-5 w-5" />} wide trigger={trigger("New quotation")}>
      <QuoteForm clients={clients} packages={packages} defaults={defaults} />
    </DialogButton>
  );
}

export function QuoteActions({ id, number, clients, packages, defaults }: { id: string; number: string; clients: ClientOption[]; packages: PackageOption[]; defaults: QuoteDefaults }) {
  return (
    <div className="flex gap-2">
      <PdfLink kind="spquote" id={id} />
      <DialogButton label="Edit" title="Edit quotation" subtitle={number} icon={edit} headerIcon={edit} wide><QuoteForm clients={clients} packages={packages} defaults={{ ...defaults, id }} /></DialogButton>
      <ConfirmButton icon={bin} label="Delete" title="Delete this quotation?" text={`${number} is deleted. This cannot be undone.`} confirmLabel="Delete" run={() => deleteSpecialDocAction(id)} />
    </div>
  );
}

/* ---------- Proposals (the project-report proposal form) ---------- */

type ProposalLists = { stack?: Row[]; brand?: Row[]; packageStats?: Row[]; budget?: Row[] };

export function AddProposalButton({ clients, today }: { clients: ClientOption[]; today: string }) {
  return (
    <DialogButton label="New proposal" title="New proposal" subtitle="For a special client" headerIcon={<FilePlus className="h-5 w-5" />} wide trigger={trigger("New proposal")}>
      <ProposalForm values={{ date: today }} lists={{}} action={saveSpecialProposalAction} picker={<ClientPick clients={clients} value="" />} />
    </DialogButton>
  );
}

export function ProposalActions({ id, number, clientId, clients, values, lists }: { id: string; number: string; clientId: string; clients: ClientOption[]; values: Row; lists: ProposalLists }) {
  return (
    <div className="flex gap-2">
      <PdfLink kind="spdoc" id={id} />
      <DialogButton label="Edit" title="Edit proposal" subtitle={number} icon={edit} headerIcon={edit} wide>
        <ProposalForm values={{ ...values, id }} lists={lists} action={saveSpecialProposalAction} picker={<ClientPick clients={clients} value={clientId} />} />
      </DialogButton>
      <ConfirmButton icon={bin} label="Delete" title="Delete this proposal?" text={`${number} is deleted. This cannot be undone.`} confirmLabel="Delete" run={() => deleteSpecialDocAction(id)} />
    </div>
  );
}

/* ---------- SRS documents (the project-report SRS form) ---------- */

const srsValues = (values: Row, extra: Row) => ({ projectCode: "", title: "", preparedFor: "", date: "", introduction: "", functional: "", nonFunctional: "", assumptions: "", ...values, ...extra });

export function AddSrsButton({ clients, today }: { clients: ClientOption[]; today: string }) {
  return (
    <DialogButton label="New SRS document" title="New SRS document" subtitle="For a special client" headerIcon={<FilePlus className="h-5 w-5" />} wide trigger={trigger("New SRS document")}>
      <SrsForm values={srsValues({}, { date: today })} action={saveSpecialSrsAction} picker={<ClientPick clients={clients} value="" />} />
    </DialogButton>
  );
}

export function SrsActions({ id, number, clientId, clients, values }: { id: string; number: string; clientId: string; clients: ClientOption[]; values: Row }) {
  return (
    <div className="flex gap-2">
      <PdfLink kind="spdoc" id={id} />
      <DialogButton label="Edit" title="Edit SRS document" subtitle={number} icon={edit} headerIcon={edit} wide>
        <SrsForm values={{ ...srsValues(values, {}), id }} action={saveSpecialSrsAction} picker={<ClientPick clients={clients} value={clientId} />} />
      </DialogButton>
      <ConfirmButton icon={bin} label="Delete" title="Delete this SRS document?" text={`${number} is deleted. This cannot be undone.`} confirmLabel="Delete" run={() => deleteSpecialDocAction(id)} />
    </div>
  );
}
