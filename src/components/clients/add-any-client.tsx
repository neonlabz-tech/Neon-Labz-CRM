"use client";

import { Gift, UserPlus, Wallet } from "lucide-react";
import { useState } from "react";
import { ExpectedForm } from "@/components/finance/expected-client";
import { ClientForm } from "@/components/special/forms";
import { DialogButton } from "@/components/ui/dialog-button";
import { cn } from "@/lib/utils";

type Kind = "paying" | "special";
const KINDS = [
  { value: "paying", label: "Paying client", hint: "Has a price. Shows in Finance.", icon: Wallet },
  { value: "special", label: "Special client", hint: "Free or sponsored. Not in Finance.", icon: Gift },
] as const;

/** One "Add client" for both kinds: the first choice decides which details are asked for. */
export function AddAnyClientButton({ start, today, packages, converted }: { start: Kind; today: string; packages: { name: string; category: string }[]; converted: string[] }) {
  const [kind, setKind] = useState<Kind>(start);
  return (
    <DialogButton label="Add client" title="Add client" subtitle="Choose the kind of client first" headerIcon={<UserPlus className="h-5 w-5" />} triggerClass="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white" trigger={<><UserPlus className="h-4 w-4" />Add client</>}>
      <div role="group" aria-label="Kind of client" className="mb-5 grid gap-3 sm:grid-cols-2">
        {KINDS.map(({ value, label, hint, icon: Icon }) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-left", kind === value ? "border-brand-500 bg-brand-50" : "border-line bg-white hover:bg-canvas")}>
            <Icon className={cn("h-5 w-5 shrink-0", kind === value ? "text-brand-700" : "text-muted")} />
            <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
          </button>
        ))}
      </div>
      {kind === "paying"
        ? <ExpectedForm today={today} packages={packages} converted={converted} values={{ business: "", service: "", amount: "", expectedMonth: today.slice(0, 7), goesTo: "project" }} />
        : <ClientForm />}
    </DialogButton>
  );
}
