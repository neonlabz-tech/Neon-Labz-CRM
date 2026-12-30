import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { MAX_WORK_TYPES, type MarketingType, type WorkType } from "@/lib/work-types";
import { saveMarketingTypesAction, saveWorkTypesAction } from "@/server/work-type-actions";

/** One row for each type: its name and the words that point to it. */
function TypeRows({ types }: { types: (WorkType & { id?: string })[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
      <span className="text-xs font-semibold text-muted">Type</span><span className="text-xs font-semibold text-muted">Words in the task title</span>
      {Array.from({ length: MAX_WORK_TYPES }, (_, i) => (
        <div key={i} className="contents">
          <input type="hidden" name={`was${i}`} value={types[i]?.name ?? ""} />
          <input type="hidden" name={`id${i}`} value={types[i]?.id ?? ""} />
          <Field label="" aria-label={`Type ${i + 1}`} name={`name${i}`} defaultValue={types[i]?.name ?? ""} maxLength={40} />
          <Field label="" aria-label={`Words for type ${i + 1}`} name={`words${i}`} defaultValue={types[i]?.words ?? ""} placeholder={types[i]?.id ? "Automatic" : undefined} maxLength={200} />
        </div>
      ))}
    </div>
  );
}

const HELP = "Put a comma between words. A task goes to the first type from the top that matches, or to Others. Clear a row to remove it.";

/** The Super Admin adds, renames or removes task types and picks whose tasks are shown. */
export function WorkTypeForm({ types, people, staff }: { types: WorkType[]; people: string[]; staff: { username: string; name: string }[] }) {
  return (
    <ActionForm action={saveWorkTypesAction} submit="Save types" className="grid gap-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Show for</legend>
        <div className="grid max-h-36 gap-x-4 gap-y-2 overflow-y-auto rounded-xl border border-line p-3 sm:grid-cols-2">
          {staff.map((s) => (
            <label key={s.username} className="flex items-center gap-2 text-sm"><input type="checkbox" name="people" value={s.username} defaultChecked={people.includes(s.username)} className="h-4 w-4 accent-brand-600" /><span className="truncate">{s.name} <span className="text-muted">· {s.username}</span></span></label>
          ))}
        </div>
      </fieldset>
      <TypeRows types={types} />
      <p className="text-xs text-muted">{HELP}</p>
    </ActionForm>
  );
}

/** The same rows for the Marketing head's types. */
export function MarketingTypeForm({ types }: { types: MarketingType[] }) {
  return (
    <ActionForm action={saveMarketingTypesAction} submit="Save types" className="grid gap-4">
      <TypeRows types={types} />
      <p className="text-xs text-muted">Automatic: the CRM already knows the words. {HELP}</p>
    </ActionForm>
  );
}
