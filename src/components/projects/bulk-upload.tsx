"use client";

import { Upload } from "lucide-react";
import { SelectField } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog-button";
import { PLAN_HELP, planTemplate } from "@/lib/bulk-plan";
import { importPlanAction } from "@/server/bulk-actions";

/** One template for milestones and tasks: download it, fill it in, upload it. */
export function BulkUpload({ projectCode, projects }: { projectCode?: string; projects?: { code: string; name: string }[] }) {
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(planTemplate())}`;
  return (
    <DialogButton large label="Bulk upload" title="Bulk upload milestones and tasks" subtitle="One template for both. Every row is one task." text="Bulk upload" headerIcon={<Upload className="h-5 w-5" />}>
      <div className="space-y-4 text-sm">
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>Download the template and open it in Excel or Google Sheets.</li>
          <li>Delete the two example rows and fill in your own.</li>
          <li>Upload it here, saved as Excel (.xlsx) or CSV. If any row is wrong, nothing is added and the rows to fix are shown.</li>
        </ol>
        <a href={href} download="milestones-and-tasks-template.csv" className="inline-flex rounded-xl border border-line px-4 py-2 font-semibold text-brand-700 hover:bg-brand-50">Download template</a>
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer font-semibold">What goes in each column</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{PLAN_HELP.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>
        <ActionForm action={importPlanAction} submit="Upload and add" resetOnSuccess className="space-y-3">
          {projectCode ? <input type="hidden" name="projectCode" value={projectCode} /> : (
            <SelectField label="Project" name="projectCode" required defaultValue="">
              <option value="">Choose a project</option>
              {(projects ?? []).map((p) => <option key={p.code} value={p.code}>{p.name} · {p.code}</option>)}
            </SelectField>
          )}
          <input type="file" name="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
        </ActionForm>
      </div>
    </DialogButton>
  );
}
