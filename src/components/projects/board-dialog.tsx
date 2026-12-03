"use client";

import { Eye } from "lucide-react";
import { useEffect, useRef } from "react";
import { DialogShell } from "@/components/ui/dialog-shell";

/** The open windows, by project code, so any cell on the page can open its project's board. */
const windows = new Map<string, HTMLDialogElement>();

type Props = { code: string; title: string; subtitle?: string; children: React.ReactNode };

/**
 * One window for a project's task board, however many rows of the page open it. The list used to build a full copy of the board
 * for every cell, which made the page heavy; now each project's board is sent once.
 */
export function BoardDialog({ code, title, subtitle, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element) windows.set(code, element);
    return () => { if (windows.get(code) === element) windows.delete(code); };
  }, [code]);
  return (
    <DialogShell dialogRef={ref} title={title} subtitle={subtitle} icon={<Eye className="h-5 w-5" />} onLeave={() => ref.current?.close()} resetOnLeave closeButton noDirtyCheck className="h-fit w-[min(72rem,calc(100vw-1rem))]">
      {children}
    </DialogShell>
  );
}

/** A project or milestone name that opens that project's board window. A milestone name opens it with only that milestone; a project name shows them all. */
export function BoardTrigger({ code, milestone, children }: { code: string; milestone?: string; children: React.ReactNode }) {
  const open = () => {
    const dialog = windows.get(code);
    if (!dialog) return;
    const cards = Array.from(dialog.querySelectorAll<HTMLElement>("[data-ms]"));
    // A milestone that is not on the board (not visible to this person) shows them all rather than an empty window.
    const focus = milestone && cards.some((card) => card.dataset.ms === milestone) ? milestone : "";
    cards.forEach((card) => { card.style.display = focus && card.dataset.ms !== focus ? "none" : ""; });
    dialog.showModal();
  };
  return (
    <button type="button" title="Milestones and tasks" aria-label="Milestones and tasks" onClick={open} className="text-left font-semibold text-brand-700 hover:underline">
      {children}
    </button>
  );
}
