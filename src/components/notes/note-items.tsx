"use client";

import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { cn, formatClock, formatDay } from "@/lib/utils";
import { deleteNoteAction, saveNoteAction, tickNoteAction } from "@/server/note-actions";

export type NoteItem = { id: string; text: string; date: string; time: string; done: boolean };

/** Adds a note, or changes one. */
function NoteForm({ note, date = "" }: { note?: NoteItem; date?: string }) {
  const uid = note?.id ?? "new";
  return (
    <ActionForm action={saveNoteAction} submit={note ? "Save" : "Add task"} resetOnSuccess={!note} className="grid gap-4 sm:grid-cols-2">
      {note && <input type="hidden" name="id" value={note.id} />}
      <div className="sm:col-span-2"><Field label="Task" id={`text-${uid}`} name="text" required maxLength={300} defaultValue={note?.text} placeholder="e.g. Call the printer about the banner" /></div>
      <Field label="Date" id={`date-${uid}`} name="date" type="date" defaultValue={note?.date ?? date} />
      <Field label="Time (optional)" id={`time-${uid}`} name="time" type="time" defaultValue={note?.time} />
    </ActionForm>
  );
}

export function AddNoteButton({ date }: { date: string }) {
  return (
    <DialogButton key={date} label="Add task" title="Add task" subtitle={formatDay(date)} headerIcon={<Plus className="h-5 w-5" />} triggerClass="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-brand-700 shadow-sm hover:bg-brand-50" trigger={<><Plus className="h-4 w-4" />Add task</>}>
      <NoteForm date={date} />
    </DialogButton>
  );
}

/** One note: a box to tick, the text, and its date. The tick shows at once and is saved behind it. */
export function NoteRow({ note, late = false, showDate = true }: { note: NoteItem; late?: boolean; showDate?: boolean }) {
  const [, start] = useTransition();
  const [ticked, setTicked] = useOptimistic(note.done);
  const toast = useToast();
  const when = [showDate && note.date ? formatDay(note.date) : "", note.time ? formatClock(note.time) : ""].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 px-5 py-2.5 hover:bg-canvas">
      <button
        type="button" role="checkbox" aria-checked={ticked} aria-label={`Done: ${note.text}`}
        onClick={() => start(async () => {
          setTicked(!ticked);
          const result = await tickNoteAction(note.id, !ticked);
          if (!result.ok) toast(false, result.message);
        })}
        className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", ticked ? "border-success bg-success text-white" : "border-line bg-white text-transparent hover:border-brand-500")}
      ><Check className="h-4 w-4" /></button>
      <div className="min-w-0 flex-1">
        <p className={cn("break-words text-sm font-medium", ticked && "text-muted line-through")}>{note.text}</p>
        {when && <p className={cn("mt-0.5 text-xs", late && !ticked ? "font-semibold text-danger" : "text-muted")}>{when}</p>}
      </div>
      <div className="flex shrink-0 [&>button]:border-transparent [&>button]:bg-transparent">
        <DialogButton label="Edit" title="Edit task" icon={<Pencil />} headerIcon={<Pencil className="h-5 w-5" />}><NoteForm note={note} /></DialogButton>
        <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title="Delete this task?" text="This cannot be undone." confirmLabel="Delete" run={() => deleteNoteAction(note.id)} />
      </div>
    </li>
  );
}
