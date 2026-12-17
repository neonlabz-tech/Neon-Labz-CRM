import { Bell, CalendarDays, CalendarRange, Inbox } from "lucide-react";
import { NoticeRow } from "@/components/notice-row";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/list-controls";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { pageOf, limitOf, skipOf, type SearchParams } from "@/lib/pagination";
import { markNoticesReadAction } from "@/server/notice-actions";
import { CompanyItem } from "@/models/company-item";
import { Notice } from "@/models/notice";
import { withNames } from "@/lib/notice-names";

/** The task a company-task notice is about, so a notice for a task that was deleted can be left out. */
const companyTitleOf = (text: string) => (/^New company task: (.+)\. Take it if you can\.$/.exec(text) ?? /took “(.+)” back\./.exec(text))?.[1];

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const page = pageOf(await searchParams);
  await connectDb();
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const todayStart = new Date(`${todayKey}T00:00:00+05:30`);
  const weekStart = new Date(todayStart.getTime() - 6 * 86_400_000);
  const [found, total, unread, today, week] = await Promise.all([
    Notice.find({ to: user.username }).sort({ createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Notice.countDocuments({ to: user.username }),
    Notice.countDocuments({ to: user.username, read: false }),
    Notice.countDocuments({ to: user.username, createdAt: { $gte: todayStart } }),
    Notice.countDocuments({ to: user.username, createdAt: { $gte: weekStart } }),
  ]);

  const titles = found.map((n) => companyTitleOf(n.text)).filter((t): t is string => !!t);
  const alive = titles.length ? new Set((await CompanyItem.find({ title: { $in: titles } }).select("title").lean()).map((t) => t.title.toLowerCase())) : new Set<string>();
  // The logins in the text (MD_001) are shown as names.
  const items = await withNames(found.filter((n) => { const t = companyTitleOf(n.text); return !t || alive.has(t.toLowerCase()); }));

  // Grouped by day, newest first.
  const TZ = "Asia/Colombo";
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
  const yesterdayKey = new Date(new Date(`${todayKey}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(d);
  const title = (key: string) => (key === todayKey ? "Today" : key === yesterdayKey ? "Yesterday" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)));
  const days: { key: string; list: typeof items }[] = [];
  for (const n of items) {
    const key = dayKey(n.createdAt);
    const last = days[days.length - 1];
    if (last && last.key === key) last.list.push(n);
    else days.push({ key, list: [n] });
  }

  const tiles = [
    { label: "Unread", value: unread, Icon: Bell, color: "border-amber-200 bg-amber-50 text-amber-700" },
    { label: "Today", value: today, Icon: CalendarDays, color: "border-indigo-200 bg-indigo-50 text-indigo-700" },
    { label: "Last 7 days", value: week, Icon: CalendarRange, color: "border-sky-200 bg-sky-50 text-sky-700" },
    { label: "All notifications", value: total, Icon: Inbox, color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  ];

  return (
    <>
      <PageHeader title="Notifications" subtitle={unread ? `${unread} unread` : "You are all caught up."}>
        {unread > 0 && <form action={markNoticesReadAction}><Button type="submit" variant="outline">Mark all as read</Button></form>}
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ label, value, Icon, color }) => (
          <div key={label} className={`flex items-center gap-3 rounded-2xl border p-4 ${color}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/70"><Icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-2xl font-extrabold leading-none">{value}</p>
              <p className="mt-1 truncate text-xs font-semibold opacity-80">{label}</p>
            </div>
          </div>
        ))}
      </div>
      {items.length === 0 ? <EmptyState title="No notifications yet" text="Payments, assignments and approvals will show up here." /> : (
        <div className="space-y-5">
          {days.map((day) => (
            <section key={day.key}>
              <h2 className="mb-2 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wide text-muted">{title(day.key)}<span className="rounded-full bg-white px-2 py-0.5 text-[11px] normal-case tracking-normal text-muted shadow-sm">{day.list.length}</span></h2>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-[0_8px_24px_rgba(28,33,66,0.10),0_2px_6px_rgba(28,33,66,0.06)]">
                {day.list.map((n) => <li key={String(n._id)}><NoticeRow id={String(n._id)} text={n.text} when={clock(n.createdAt)} link={n.link} read={n.read} /></li>)}
              </ul>
            </section>
          ))}
        </div>
      )}
      <Pagination page={page} total={total} query={{}} />
    </>
  );
}
