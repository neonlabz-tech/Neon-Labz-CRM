"use client";

import { Clock, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { celebrate } from "@/components/confetti";
import { cn, formatDay } from "@/lib/utils";

export type ScoreDetail = {
  score: number;
  rank: number;
  of: number;
  team: "software" | "marketing" | "sales";
  /** Tasks given to this person in the period. */
  assigned: number;
  left: number;
  /** Days of tasks being overdue in the period, and the points each one costs. */
  overdueDays: number;
  overduePenalty: number;
  converted: number;
  leave: number;
  nonApproved: number;
  /** Points from company tasks marked Done in the period: 2 extra points each. */
  bonus: number;
  /** The score of 3rd place, so everyone else can see what top 3 takes. */
  thirdScore: number | null;
  /** Finished work counted in the period, and how much 1st to 3rd place needs. */
  done: number;
  podiumMin: number;
  days: number;
  penalty: number;
  /** The tasks behind the overdue days: when each was due, when it was finished (null while open) and the days it cost. */
  lateTasks?: { code: string; project: string; title: string; due: string; finished: string | null; days: number; company: boolean }[];
  /** No work is counted for this person yet (no task given, or no Sales target), so there is a score of 0 but no place. */
  unranked?: boolean;
};

const PLACE = [
  { label: "1st" },
  { label: "2nd" },
  { label: "3rd" },
];

/** Shown over the confetti when 1st place is celebrated. */
const FIRST_MESSAGE = "🎉 Wow! 1st place. Keep it until month end! 🏆";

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

/** One score modifier: its name, a small tag with the points each one is worth, and the count. */
function Row({ label, tag, bad, value, loss }: { label: string; tag: string; bad?: boolean; value: React.ReactNode; loss?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className="flex items-center gap-2 text-ink">{label}{tag && <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold", loss ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-700")}>{tag}</span>}</span>
      <span className={cn("font-bold tabular-nums", bad ? "text-danger" : "text-brand-600")}>{value}</span>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-brand-200 bg-white px-3 py-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="font-bold tabular-nums text-ink">{value}</span>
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

  // Confetti for 1st place: once a day when the page loads, and again whenever the chip is clicked.
  const first = !d.unranked && d.rank === 1 && d.score > 0;
  useEffect(() => {
    if (!first) return;
    const key = `neon-first-place-${new Date().toDateString()}`;
    try { if (localStorage.getItem(key)) return; } catch { /* storage may be blocked: then it plays on every load */ }
    const stop = celebrate(FIRST_MESSAGE);
    // Remembered only once it has played, so reloading during the animation does not skip it.
    const mark = setTimeout(() => { try { localStorage.setItem(key, "1"); } catch { /* ignore */ } }, 3000);
    return () => { stop?.(); clearTimeout(mark); };
  }, [first]);

  const place = !d.unranked && d.rank <= 3 ? PLACE[d.rank - 1] : null;
  // One look for every place: a soft purple, rounded box with a purple border.
  const tone = "border-[#8b5cf6] bg-[#faf7ff] text-[#2e1065] shadow-[0_4px_14px_rgba(139,92,246,0.18)]";
  const gap = d.thirdScore === null ? null : Math.max(0, d.thirdScore - d.score);
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); if (first) celebrate(FIRST_MESSAGE); }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`Your score for the last ${d.days} days. Click for details.`}
        className={cn("inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-2xl border px-2.5 text-xs font-bold transition sm:gap-1.5 sm:px-3 sm:text-sm hover:brightness-95", tone)}
      >
        <span aria-hidden="true" className="text-base leading-none">{d.unranked || d.score === 0 ? "😞" : emojiFor(d.rank)}</span>
        {d.unranked ? `Score ${d.score}` : `${place ? place.label : ordinal(d.rank)} Rank`}
      </button>
      {open && (
        <div role="dialog" aria-label="Your score" className="absolute right-0 top-full z-50 mt-2 w-80 cursor-pointer max-w-[calc(100vw-1rem)] max-h-[calc(100vh-6rem)] overflow-y-auto max-sm:fixed max-sm:inset-x-2 max-sm:top-[4.5rem] max-sm:mt-0 max-sm:w-auto max-sm:max-w-none rounded-2xl border border-brand-200 bg-gradient-to-b from-brand-50 to-white p-4 shadow-[0_24px_60px_rgba(46,16,101,0.40),0_8px_20px_rgba(46,16,101,0.25)]">
          {first && <p className="brand-gradient mb-3 rounded-xl px-3 py-2 text-center text-sm font-extrabold text-white">{FIRST_MESSAGE}</p>}
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">Your score · last {d.days} days</p>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted"><Clock className="h-3 w-3" />Every 15m</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            {d.unranked ? (
              <p className="text-xl font-extrabold text-ink">No place yet</p>
            ) : (
              <p className="text-4xl font-extrabold leading-none text-ink">{place ? place.label : ordinal(d.rank)}<span className="ml-1.5 text-sm font-semibold text-muted">of {d.of}</span></p>
            )}
            <div className="shrink-0 whitespace-nowrap rounded-xl border border-brand-200 bg-white px-3 py-1.5">
              <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">Score</span>
              <span className="text-lg font-extrabold text-ink">{d.score}</span><span className="text-sm text-muted"> / 100</span>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/70 p-3">
            {d.unranked ? (
              <p className="text-xs text-brand-700">{`Nothing is counted for you in the last ${d.days} days yet. Your place shows once you have work counted.`}</p>
            ) : (
              <>
                <div className="flex items-center justify-between text-sm font-bold text-ink">
                  <span className="inline-flex items-center gap-1.5"><Trophy className="h-4 w-4 text-brand-600" />Top 3 eligibility</span>
                  {place && <span className="text-brand-700">In the top 3</span>}
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-100"><div className="brand-gradient h-full rounded-full" style={{ width: `${place ? 100 : Math.min(100, Math.round((d.done / d.podiumMin) * 100))}%` }} /></div>
                <p className="mt-2 text-xs text-brand-700">
                  {place ? "You are in the top 3. Keep it up." : d.done < d.podiumMin ? "Keep finishing your tasks to qualify." : gap === null ? "Top 3 will show once more people have a score." : `Top 3 starts at ${d.thirdScore}. You need ${gap} more point${gap === 1 ? "" : "s"}.`}
                </p>
              </>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {d.team === "sales" ? (
              <Tile label="Clients converted" value={d.converted} />
            ) : (
              <div className="col-span-2"><Tile label="Tasks left" value={d.left} /></div>
            )}
          </div>
          <p className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wide text-brand-600">Score modifiers</p>
          <div className="divide-y divide-brand-100">
            {d.team !== "sales" && <Row label="Late days" tag={`−${d.overduePenalty} each`} loss value={d.overdueDays} bad={d.overdueDays > 0} />}
            {d.team !== "sales" && d.lateTasks && d.lateTasks.length > 0 && (
              <div className="py-2">
                <p className="mb-1.5 text-[11px] font-semibold text-muted">Where the late days come from (tasks finished late count too)</p>
                <ul className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl bg-rose-50/70 p-2.5 text-xs text-ink">
                  {d.lateTasks.map((t, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold" title={t.title}>{t.company ? "Company task: " : ""}{t.title}</span>
                        <span className="block text-muted">{t.code && <span className="rounded bg-white px-1 py-0.5 font-mono text-[11px] font-bold text-ink">{t.code}</span>}{t.code && t.project ? " " : ""}{t.project}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-muted">
                          <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold", t.finished ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{t.finished ? "Done" : "Open"}</span>
                          <span>Due {formatDay(t.due)}{t.finished ? ` · finished ${formatDay(t.finished)}` : ""}</span>
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-danger">−{t.days * d.overduePenalty}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Row label="Company tasks done" tag="+2 each" value={d.bonus > 0 ? `+${d.bonus}` : 0} />
            <Row label="Leave days" tag="" value={d.leave} />
            <Row label="Non-approved leave" tag={`−${d.penalty} each`} loss value={d.nonApproved} bad={d.nonApproved > 0} />
          </div>
        </div>
      )}
    </div>
  );
}
