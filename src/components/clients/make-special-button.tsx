"use client";

import { Gift } from "lucide-react";
import { SPECIAL_TYPE_OPTIONS } from "@/components/special/forms";
import { DialogButton } from "@/components/ui/dialog-button";
import { SelectField } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { makeSpecialClientAction } from "@/server/special-actions";

/** Turns a normal client into a special (free) one. */
export function MakeSpecialButton({ code, name }: { code: string; name: string }) {
  return (
    <DialogButton label="Make special" title="Make special (free)" subtitle={name} icon={<Gift className="h-4 w-4" />} headerIcon={<Gift className="h-5 w-5" />}>
      <ActionForm action={makeSpecialClientAction} submit="Make special">
        <input type="hidden" name="code" value={code} />
        <SelectField label="Type" name="type" required defaultValue="Business">{SPECIAL_TYPE_OPTIONS.map((t) => <option key={t}>{t}</option>)}</SelectField>
        <p className="text-sm text-muted">For work you do for free. The client leaves Finance, and an unpaid price or installments set there are removed. The project and team stay. A client who has already paid can&apos;t be made special.</p>
      </ActionForm>
    </DialogButton>
  );
}
