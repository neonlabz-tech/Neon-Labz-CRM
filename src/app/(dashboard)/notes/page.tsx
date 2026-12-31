import { ChevronDown, ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import Link from "next/link";
import { AddNoteButton, NoteRow, type NoteItem } from "@/components/notes/note-items";
import { DesktopAlertButton } from "@/components/notes/note-reminder";
import { PageHeader } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { ISO_DATE, addDays, todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { monthLabel } from "@/lib/finance";
import { param, type SearchParams } from "@/lib/pagination";
import { cn, formatClock, formatDay } from "@/lib/utils";
import { Note } from "@/models/note";

export const metadata = { title: "My notes" };

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FIELDS = "text date time done";
const UPCOMING = 5;
const inDay = (a: NoteItem, b: NoteItem) => Number(a.done) - Number(b.done) || (a.time || "00:00").localeCompare(b.time || "00:00");
const weekday = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

function Group({ title, tone, notes, late, showDate }: { title: string; tone: string; notes: NoteItem[]; late?: boolean; showDate?: boolean }) {
  if (notes.length === 0) return null;
  return (
    <section className="border-t border-line pt-4">
      <h3 className={cn("mb-1 flex items-center gap-2 px-5 text-xs font-bold", tone)}>{title}<span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted">{notes.length}</span></h3>
      <ul>{notes.map((n) => <NoteRow key={n.id} note={n} late={late} showDate={showDate} />)}</ul>
    </section>
  );
}

/** A person's own reminders: the month on the left, the chosen day's list beside it. Nobody else sees them and they are not part of any score. */
export default async function NotesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const day = ISO_DATE.test(param(sp, "day")) && !Number.isNaN(Date.parse(param(sp, "day"))) ? param(sp, "day") : "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(param(sp, "month")) ? param(sp, "month") : (day || today).slice(0, 7);
  const mine = { owner: user.username };
  const toItem = (n: { _id: unknown; text: string; date: string; time: string; done: boolean }): NoteItem => ({ id: String(n._id), text: n.text, date: n.date, time: n.time, done: n.done });

  // The month as whole weeks from Monday, with the last and first days of the months beside it.
  const first = `${month}-01`;
  const start = addDays(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
  const next = addDays(first, 32).slice(0, 7);
  const cells: string[] = [];
  for (let d = start; d < `${next}-01` || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);
  const chosen = day && cells.includes(day) ? day : month === today.slice(0, 7) ? today : first;

  await connectDb();
  const [found, late, coming, loose, finished] = await Promise.all([
    Note.find({ ...mine, date: { $gte: start, $lte: cells.at(-1)! } }).select(FIELDS).lean().then((rows) => rows.map(toItem).sort(inDay)),
    Note.find({ ...mine, done: false, date: { $gt: "", $lt: today } }).select(FIELDS).sort({ date: 1, time: 1 }).lean().then((rows) => rows.map(toItem)),
    Note.find({ ...mine, done: false, date: { $gt: today } }).select(FIELDS).sort({ date: 1, time: 1 }).limit(UPCOMING).lean().then((rows) => rows.map(toItem)),
    Note.find({ ...mine, done: false, date: "" }).select(FIELDS).sort({ createdAt: 1 }).lean().then((rows) => rows.map(toItem)),
    Note.find({ ...mine, done: true, date: "" }).select(FIELDS).sort({ doneAt: -1 }).limit(10).lean().then((rows) => rows.map(toItem)),
  ]);
  const on = (d: string) => found.filter((n) => n.date === d);
  const list = on(chosen);
  const isToday = chosen === today;
  const left = list.filter((n) => !n.done).length;
  const link = (m: string, d = "") => `/notes?month=${m}${d ? `&day=${d}` : ""}`;
  const arrow = "grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand-700 hover:shadow-sm";

  return (
    <>
      <PageHeader title="My notes" subtitle="For your own reminders. No points for these."><DesktopAlertButton /></PageHeader>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.9fr)_minmax(20rem,1fr)]">
        <section aria-label="Calendar" className="rounded-3xl border border-line bg-white p-3 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3 px-1">
            <h2 className="text-xl font-bold sm:text-2xl">{monthLabel(month)}</h2>
            <div className="flex items-center rounded-xl bg-canvas p-1">
              <Link prefetch={false} scroll={false} href={link(addDays(first, -1).slice(0, 7))} aria-label="Previous month" className={arrow}><ChevronLeft className="h-4 w-4" /></Link>
              <Link prefetch={false} scroll={false} href="/notes" className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold hover:bg-white hover:text-brand-700 hover:shadow-sm">Today</Link>
              <Link prefetch={false} scroll={false} href={link(next)} aria-label="Next month" className={arrow}><ChevronRight className="h-4 w-4" /></Link>
            </div>
          </div>
          <div className="grid grid-cols-7 pb-2 text-center text-xs font-semibold text-muted">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((d) => {
              const items = on(d);
              const open = items.some((n) => !n.done);
              const picked = d === chosen;
              return (
                <Link prefetch={false} scroll={false} key={d} href={link(month, d)} aria-label={`${formatDay(d)}, ${items.length} task${items.length === 1 ? "" : "s"}`} aria-current={picked ? "date" : undefined} className={cn("flex min-h-12 min-w-0 flex-col items-center gap-1 rounded-xl border p-1 transition-colors sm:min-h-24 sm:items-stretch sm:p-1.5", picked ? "border-brand-500 bg-brand-50" : "border-transparent hover:bg-brand-50", !picked && (d.startsWith(month) ? "bg-canvas/70" : "bg-transparent opacity-50"))}>
                  <span className={cn("grid h-7 w-7 place-items-center rounded-full text-xs font-bold", d === today ? "brand-gradient text-white" : picked && "text-brand-700")}>{Number(d.slice(8))}</span>
                  {items.length > 0 && <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full sm:hidden", !open ? "bg-success" : d < today ? "bg-danger" : "bg-brand-500")} />}
                  {items.slice(0, 2).map((n) => <span key={n.id} className={cn("hidden truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold sm:block", n.done ? "bg-success-soft text-success line-through" : d < today ? "bg-danger-soft text-danger" : "bg-brand-100 text-brand-700")}>{n.time ? `${formatClock(n.time)} ` : ""}{n.text}</span>)}
                  {items.length > 2 && <span className="hidden px-1 text-[11px] font-semibold text-muted sm:block">+{items.length - 2} more</span>}
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-label="Tasks" className="space-y-4 overflow-hidden rounded-3xl border border-line bg-white pb-4 shadow-sm">
          <header className="flex items-center gap-4 bg-gradient-to-r from-[#44208f] to-[#6e46c9] px-5 py-4 text-white">
            <span className="text-4xl font-extrabold leading-none">{Number(chosen.slice(8))}</span>
            <div className="min-w-0 flex-1"><h2 className="font-bold leading-tight">{isToday ? "Today" : weekday(chosen)}</h2><p className="text-xs text-white/80">{left ? `${left} to do` : monthLabel(chosen.slice(0, 7))}</p></div>
            <AddNoteButton date={chosen} />
          </header>
          {list.length === 0 ? <p className="flex flex-col items-center gap-2 px-5 py-6 text-sm text-muted"><PartyPopper className="h-6 w-6 text-brand-500" />Nothing to do</p> : <ul>{list.map((n) => <NoteRow key={n.id} note={n} late={chosen < today} showDate={false} />)}</ul>}
          {isToday && (
            <>
              <Group title="Late" tone="text-danger" notes={late} late />
              <Group title="Coming up" tone="text-brand-700" notes={coming} />
            </>
          )}
          {isToday && <Group title="No date" tone="text-ink" notes={loose} />}
          {isToday && finished.length > 0 && (
            <details className="group border-t border-line pt-4">
              <summary className="flex cursor-pointer list-none items-center gap-1 px-5 text-xs font-bold text-muted">Done, no date<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
              <ul className="mt-1">{finished.map((n) => <NoteRow key={n.id} note={n} />)}</ul>
            </details>
          )}
        </section>
      </div>
    </>
  );
}
