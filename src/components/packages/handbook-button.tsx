"use client";

import { BookOpen } from "lucide-react";
import { DialogButton } from "@/components/ui/dialog-button";
import { ActionForm } from "@/components/ui/form";
import { formatMoney } from "@/lib/money";
import { addHandbookPackagesAction } from "@/server/handbook-action";

type Item = { no: string; name: string; category: string; price: number; duration: string; from: boolean; added: boolean };

/** Adds the packages of the Sales Team Handbook in one go. */
export function HandbookButton({ items }: { items: Item[] }) {
  const left = items.filter((i) => !i.added).length;
  return (
    <DialogButton label="Add from handbook" title="Add packages from the handbook" subtitle={`${left} new · ${items.length - left} already in your list`} headerIcon={<BookOpen className="h-5 w-5" />} triggerClass="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold hover:bg-brand-50" trigger={<><BookOpen className="h-4 w-4" />Add from handbook</>}>
      <ActionForm key={left} action={addHandbookPackagesAction} submit="Add ticked packages">
        <p className="text-sm text-muted">Untick any you do not want. A package with the same name is not added again.</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {items.map((i) => (
            <li key={i.name}>
              <label className={`flex items-center gap-3 px-3 py-2.5 text-sm ${i.added ? "opacity-60" : "cursor-pointer hover:bg-canvas"}`}>
                <input type="checkbox" name="pick" value={i.name} defaultChecked={!i.added} disabled={i.added} className="h-4 w-4 shrink-0 accent-brand-600" />
                <span className="w-8 shrink-0 text-xs font-semibold text-muted">{i.no}</span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{i.name}</span><span className="text-xs text-muted">{i.category}{i.added ? " · already in your list" : ""}</span></span>
                <span className="shrink-0 text-right"><span className="block font-semibold">{i.from ? "From " : ""}{formatMoney(i.price)}</span><span className="text-xs text-muted">{i.duration}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </ActionForm>
    </DialogButton>
  );
}
