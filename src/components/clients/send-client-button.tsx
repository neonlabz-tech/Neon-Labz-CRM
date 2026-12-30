"use client";

import { Send } from "lucide-react";
import { DialogButton } from "@/components/ui/dialog-button";
import { SelectField } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { sendClientAction } from "@/server/client-actions";

/** The Super Admin chooses who sees a client: the PM, Marketing, both, or nobody yet. */
export function SendClientButton({ code, name, held, work }: { code: string; name: string; held: boolean; work: string }) {
  return (
    <DialogButton label={held ? "Send" : "Change who gets it"} title="Who does the work?" subtitle={name} variant={held ? "primary" : "outline"} icon={held ? undefined : <Send className="h-4 w-4" />} headerIcon={<Send className="h-5 w-5" />}>
      <ActionForm action={sendClientAction} submit="Save" className="space-y-4">
        <input type="hidden" name="code" value={code} />
        <SelectField key={`${held}-${work}`} label="Send to" name="target" required defaultValue={work}>
          <option value="software">Project Manager (software work)</option>
          <option value="marketing">Marketing</option>
          <option value="both">Project Manager and Marketing</option>
          <option value="none">Nobody yet (only you see the client)</option>
        </SelectField>
        <p className="text-xs text-muted">They get a notification and find the client in their Clients list, where they start the project. They do not see prices or payments.</p>
      </ActionForm>
    </DialogButton>
  );
}
