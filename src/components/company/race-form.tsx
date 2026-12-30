import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { MAX_LEVELS, type Level } from "@/lib/race-levels";
import { saveRaceAction } from "@/server/race-actions";

/** The Super Admin changes the level names, what each needs, and the first day that counts. */
export function RaceForm({ start, levels }: { start: string; levels: Level[] }) {
  return (
    <ActionForm action={saveRaceAction} submit="Save race" className="grid gap-3">
      <Field label="Count work from (empty = everything)" name="start" type="date" defaultValue={start} />
      <div className="grid grid-cols-[1.5rem_1fr_7rem] items-center gap-x-3 gap-y-2">
        <span /><span className="text-xs font-semibold text-muted">Level name</span><span className="text-xs font-semibold text-muted">Points to unlock</span>
        {Array.from({ length: MAX_LEVELS }, (_, i) => (
          <div key={i} className="contents">
            <span className="text-sm font-bold text-muted">{i + 1}</span>
            <Field label="" aria-label={`Level ${i + 1} name`} name={`name${i}`} defaultValue={levels[i]?.name ?? ""} maxLength={24} />
            <Field label="" aria-label={`Level ${i + 1} points`} name={`need${i}`} type="number" min="1" step="1" defaultValue={levels[i] ? String(levels[i]!.need) : ""} />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">Use 5 to 12 levels. Leave the rest empty.</p>
    </ActionForm>
  );
}
