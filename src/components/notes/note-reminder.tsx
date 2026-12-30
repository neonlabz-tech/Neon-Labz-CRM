"use client";

import { BellRing, Check, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { todayISO } from "@/lib/dates";
import type { DueNote } from "@/lib/notes-due";
import { formatClock, formatDay } from "@/lib/utils";
import { tickNoteAction } from "@/server/note-actions";

const STORE = "nl_note_reminders";
const NEVER = Number.MAX_SAFE_INTEGER;
const SNOOZE_MS = 10 * 60_000;
const SHOWN = 4;

/** Which reminders were closed in this browser, and until when. With no storage it is only remembered until the page is reloaded. */
type Closed = Record<string, number>;
let memory: Closed = {};
function readClosed(): Closed {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    return saved && typeof saved === "object" ? (saved as Closed) : {};
  } catch {
    return memory;
  }
}
function saveClosed(next: Closed) {
  memory = next;
  try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* kept in memory only */ }
}

const clock = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
/** A note with a time is reminded at that time. The others (no time, or late) come once a day, when the CRM is opened. */
const keyOf = (n: DueNote, today: string) => (n.date === today && n.time ? `${n.id}|${n.date}|${n.time}` : `${n.id}|day|${today}`);

export function NoteReminder({ notes }: { notes: DueNote[] }) {
  // The newest list wins: a fresh page from the server, or the check below.
  const [fetched, setFetched] = useState<{ from: DueNote[]; list: DueNote[] } | null>(null);
  const list = fetched?.from === notes ? fetched.list : notes;
  const [due, setDue] = useState<{ key: string; note: DueNote }[]>([]);
  const alerted = useRef(new Set<string>());
  const [pending, start] = useTransition();
  const toast = useToast();

  const check = useCallback(() => {
    const today = todayISO();
    const time = clock();
    const closed = readClosed();
    const now = Date.now();
    const next = list.map((note) => ({ key: keyOf(note, today), note })).filter(({ key, note }) => !(note.date === today && note.time && note.time > time) && now >= (closed[key] ?? 0));
    setDue((old) => (old.length === next.length && old.every((o, i) => o.key === next[i]!.key && o.note.text === next[i]!.note.text) ? old : next));
    // In another tab or window, the computer's own alert is used when the person turned it on.
    if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
      for (const { key, note } of next) {
        const mark = `${key}|${closed[key] ?? 0}`;
        if (alerted.current.has(mark)) continue;
        alerted.current.add(mark);
        try {
          const alert = new Notification("NeonLabz CRM · My notes", { body: `${note.time ? `${formatClock(note.time)} · ` : ""}${note.text}`, tag: mark });
          alert.onclick = () => { window.focus(); alert.close(); };
        } catch { /* some phones do not allow it from a page */ }
      }
    }
  }, [list]);

  useEffect(() => {
    const first = window.setTimeout(check, 1200);
    const timer = window.setInterval(check, 15_000);
    window.addEventListener("storage", check);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.removeEventListener("storage", check); };
  }, [check]);

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/notes/today", { cache: "no-store" });
        if (response.ok) setFetched({ from: notes, list: (await response.json()) as DueNote[] });
      } catch { /* offline: the next check tries again */ }
    };
    const timer = window.setInterval(load, 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [notes]);

  if (due.length === 0) return null;
  const close = (keys: string[], until: number) => {
    // Only reminders that can still come back are kept, so the saved list stays small.
    const today = todayISO();
    const live = new Set(list.map((n) => keyOf(n, today)));
    const kept = Object.fromEntries(Object.entries(readClosed()).filter(([key]) => live.has(key)));
    saveClosed({ ...kept, ...Object.fromEntries(keys.map((key) => [key, until])) });
    check();
  };
  const today = todayISO();
  return (
    <section role="alertdialog" aria-label="Reminder" className="fixed bottom-4 left-1/2 z-40 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-brand-300 bg-white p-4 shadow-2xl">
      <div className="mb-2 flex items-center gap-2.5">
        <span className="brand-gradient grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white"><BellRing className="h-4 w-4" /></span>
        <h2 className="flex-1 font-bold">{due.length === 1 ? "Reminder" : `${due.length} reminders`}</h2>
        <button type="button" aria-label="Close" onClick={() => close(due.map((d) => d.key), NEVER)} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-brand-50"><X className="h-4 w-4" /></button>
      </div>
      <ul className="divide-y divide-line">
        {due.slice(0, SHOWN).map(({ key, note }) => (
          <li key={key} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold">{note.text}</p>
              <p className={`text-xs ${note.date < today ? "font-semibold text-danger" : "text-muted"}`}>{note.date < today ? `Late · ${formatDay(note.date)}` : note.time ? formatClock(note.time) : "Today"}</p>
            </div>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => {
              const result = await tickNoteAction(note.id, true);
              if (result.ok) close([key], NEVER);
              else toast(false, result.message);
            })}><Check className="h-4 w-4" />Done</Button>
          </li>
        ))}
      </ul>
      {due.length > SHOWN && <p className="pb-1 text-xs text-muted">and {due.length - SHOWN} more</p>}
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="outline" onClick={() => close(due.map((d) => d.key), Date.now() + SNOOZE_MS)}>Remind me in 10 minutes</Button>
        <Link prefetch={false} href="/notes" onClick={() => close(due.map((d) => d.key), NEVER)} className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50">Open My notes</Link>
      </div>
    </section>
  );
}

/** Asks the browser to allow alerts on the computer, for when the CRM is open in another tab. Gone once the person has answered. */
export function DesktopAlertButton() {
  const [ask, setAsk] = useState(false);
  const toast = useToast();
  useEffect(() => {
    // The browser's answer is only known here, after the page has opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAsk("Notification" in window && Notification.permission === "default");
  }, []);
  if (!ask) return null;
  return (
    <Button variant="outline" onClick={async () => {
      const answer = await Notification.requestPermission();
      setAsk(answer === "default");
      if (answer !== "default") toast(answer === "granted", answer === "granted" ? "Desktop alerts are on." : "Desktop alerts are blocked. You can allow them in the browser settings.");
    }}><BellRing className="h-4 w-4" />Turn on desktop alerts</Button>
  );
}
