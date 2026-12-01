"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ScoreDetail = {
  score: number;
  rank: number;
  of: number;
  team: "software" | "marketing" | "sales";
  left: number;
  /** Days of tasks being overdue in the period, and the points each one costs. */
  overdueDays: number;
  overduePenalty: number;
  converted: number;
  leave: number;
  nonApproved: number;
  /** Company tasks marked Done in the period: 1 extra point each. */
  bonus: number;
  /** The score of 3rd place, so everyone else can see what top 3 takes. */
  thirdScore: number | null;
  days: number;
  penalty: number;
  /** No work is counted for this person yet (no task given, or no Sales target), so there is a score of 0 but no place. */
  unranked?: boolean;
};

const PLACE = [
  { label: "1st", style: "border-amber-300 bg-amber-100 text-amber-800" },
  { label: "2nd", style: "border-slate-300 bg-slate-100 text-slate-700" },
  { label: "3rd", style: "border-orange-300 bg-orange-100 text-orange-800" },
];

/** One emoji for each place: medals for the top 3, then a different one down to 10th, and one for everyone after. */
const EMOJI = ["🥇", "🥈", "🥉", "🚀", "⭐", "👍", "💫", "✨", "🌟", "🎯"];
/** Someone with nothing counted yet and anyone whose score is 0 get 😞. */
const emojiFor = (rank: number) => EMOJI[rank - 1] ?? "💪";

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

function Line({ label, value, bad }: { label: string; value: React.ReactNode; bad?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("font-semibold tabular-nums", bad ? "text-danger" : "text-ink")}>{value}</dd>
    </div>
  );
}

/** The chip beside the bell. Click it for how the score was worked out. */
export function ScoreChipMenu({ d }: { d: ScoreDetail }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const place = !d.unranked && d.rank <= 3 ? PLACE[d.rank - 1] : null;
  const gap = d.thirdScore === null ? null : Math.max(0, d.thirdScore - d.score);
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`Your score for the last ${d.days} days. Click for details.`}
        className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition hover:brightness-95", place ? place.style : "border-line bg-brand-50 text-brand-700")}
      >
        <span aria-hidden="true">{d.unranked || d.score === 0 ? "😞" : emojiFor(d.rank)}</span>
        {d.unranked ? `Score ${d.score}` : `${place ? place.label : ordinal(d.rank)} · ${d.score}`}
      </button>
      {open && (
        <div role="dialog" aria-label="Your score" className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-line bg-white p-4 shadow-xl">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Your score · last {d.days} days</p>
          <p className="mt-1 text-3xl font-bold text-ink">{d.score}<span className="text-base font-semibold text-muted"> / 100</span></p>
          <p className="text-sm text-muted">{d.unranked ? "No place yet" : place ? `${place.label} place in the company` : `Rank ${d.rank} of ${d.of}`}</p>
          <dl className="mt-3 divide-y divide-line border-t border-line">
            {d.team === "sales" ? (
              <Line label="Clients converted" value={d.converted} />
            ) : (
              <>
                <Line label="Tasks left" value={d.left} />
                <Line label={`Overdue days (−${d.overduePenalty} each)`} value={d.overdueDays} bad={d.overdueDays > 0} />
              </>
            )}
            <Line label="Company tasks done (+1 each)" value={d.bonus > 0 ? `+${d.bonus}` : 0} />
            <Line label="Leave days" value={d.leave} />
            <Line label={`Non-approved leave (−${d.penalty} each)`} value={d.nonApproved} bad={d.nonApproved > 0} />
          </dl>
          <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-700">
            {d.unranked ? `Nothing is counted for you in the last ${d.days} days yet. Your place shows once you have work counted.` : place ? "You are in the top 3. Keep it up." : gap === null ? "Top 3 will show once more people have a score." : `Top 3 starts at ${d.thirdScore}. You need ${gap} more point${gap === 1 ? "" : "s"}.`}
          </p>
          <p className="mt-2 text-[11px] text-muted">Updated every 15 minutes.</p>
        </div>
      )}
    </div>
  );
}
