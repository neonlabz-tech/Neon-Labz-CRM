"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markNoticeReadAction } from "@/server/notice-actions";
import { kindOf, UNREAD_ROW, withTitle } from "@/components/notice-style";
import { cn } from "@/lib/utils";

/** One row of the Notifications page. Opening it (or clicking it when it has no page) marks just that notification as read. */
export function NoticeRow({ id, text, when, link, read }: { id: string; text: string; when: string; link: string; read: boolean }) {
  const [done, setDone] = useState(read);
  const [, start] = useTransition();
  function mark() {
    if (done) return;
    setDone(true);
    start(() => markNoticeReadAction(id));
  }
  const { Icon, tint, label } = kindOf(text);
  const body = (
    <span className="flex items-start gap-3.5">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", tint)}><Icon className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 flex-1 pt-0.5">
        <span className={cn("block text-sm leading-relaxed", done ? "text-ink/70" : "font-medium text-ink")}>{withTitle(text)}</span>
        <span className={cn("mt-1.5 inline-block rounded-full px-2.5 py-1 text-xs font-bold", tint)}>{label}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-2 pt-1">
        <span className="text-xs tabular-nums text-muted">{when}</span>
        {!done && <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-label="Unread" />}
      </span>
    </span>
  );
  const cls = cn("block px-4 py-3.5 transition-colors", done && "hover:bg-brand-50", !done && UNREAD_ROW);
  return link
    ? <Link prefetch={false} href={link} onClick={mark} className={cls}>{body}</Link>
    : <button type="button" onClick={mark} className={cn(cls, "w-full text-left")}>{body}</button>;
}

/** A link in the dashboard's "New for you" card that marks its notification as read when opened. */
export function NoticeLink({ id, link, children }: { id: string; link: string; children: React.ReactNode }) {
  const [, start] = useTransition();
  return <Link prefetch={false} href={link} onClick={() => start(() => markNoticeReadAction(id))} className="font-medium text-brand-700 hover:underline">{children}</Link>;
}
