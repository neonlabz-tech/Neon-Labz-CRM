"use client";

import { Upload } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog-button";
import { CONTENT_HELP, contentTemplate } from "@/lib/bulk-content";
import { importContentPlansAction } from "@/server/bulk-content-actions";

/** One template for content plans: download it, fill it in (one row per post), upload it. */
export function PlanBulkUpload({ clients = [] }: { clients?: { code: string; name: string }[] }) {
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(contentTemplate(clients[0]?.code))}`;
  return (
    <DialogButton large label="Bulk upload" title="Bulk upload content plans" subtitle="Every row is one post. Rows with the same client and plan title make one plan." text="Bulk upload" headerIcon={<Upload className="h-5 w-5" />}>
      <div className="space-y-4 text-sm">
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>Download the template and open it in Excel or Google Sheets.</li>
          <li>Delete the two example rows and fill in your own.</li>
          <li>Upload it here, saved as Excel (.xlsx) or CSV. If any row is wrong, nothing is added and the rows to fix are shown.</li>
        </ol>
        <a href={href} download="content-plans-template.csv" className="inline-flex rounded-xl border border-line px-4 py-2 font-semibold text-brand-700 hover:bg-brand-50">Download template</a>
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer font-semibold">What goes in each column</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{CONTENT_HELP.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer font-semibold">Your clients: the codes to use ({clients.length})</summary>
          {clients.length === 0 ? <p className="mt-2 text-muted">No clients yet. Add one in Client info first.</p> : (
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-muted">{clients.map((c) => <li key={c.code}><span className="font-semibold text-ink">{c.code}</span> · {c.name}</li>)}</ul>
          )}
        </details>
        <ActionForm action={importContentPlansAction} submit="Upload and add" resetOnSuccess className="space-y-3">
          <input type="file" name="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
        </ActionForm>
      </div>
    </DialogButton>
  );
}
