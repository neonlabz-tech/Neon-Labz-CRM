import Link from "next/link";
import { CircleHelp, Monitor, Smartphone, Tablet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { duration, isWeekend } from "@/lib/attendance";
import { KIND_LABEL, type DeviceInfo } from "@/lib/device";
import { ALL_LIMIT, escapeRegex, pageOf, PAGE_SIZE, param, type SearchParams } from "@/lib/pagination";
import { Audit } from "@/models/audit";
import { Employee } from "@/models/hrms";
import { User } from "@/models/user";

export const metadata = { title: "Activity log" };

const tone = (action: string) => (action.includes("denied") || action.includes("failed") || action.includes("deleted") ? "danger" : action.startsWith("login") || action === "logout" ? "info" : "brand");

const LABELS: Record<string, string> = {
  "login.ok": "Session", "login.failed": "Sign-in failed", "login.denied": "Sign-in blocked", "logout": "Signed out",
  "payment.approved": "Payment approved", "payment.cancelled": "Payment rejected",
  "project.created": "Project created", "project.updated": "Project updated", "project.archived": "Project moved to history", "project.restored": "Project moved back to active",
};
/** "hrms.employee.created" reads as "Hrms employee created" when there is no hand-written label. */
const readable = (action: string) => LABELS[action] ?? (action.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase()));

const SHOW: Record<string, { label: string; rx: string }> = {
  sessions: { label: "Sign-ins and sign-outs", rx: "^(login|logout)" },
  passwords: { label: "Passwords", rx: "password" },
  approvals: { label: "Approvals", rx: "approv|cancel" },
  risky: { label: "Deletions and blocked", rx: "deleted|denied|failed" },
};

/**
 * A fresh start for the sign-in records: sign-ins, sign-outs and blocked tries from before this moment are not shown (they were test entries).
 * Nothing is deleted; to see everything again, set this to an old date such as "2000-01-01T00:00:00Z".
 */
const LOG_STARTS = new Date("2026-12-18T02:28:00+05:30");

const ICONS = { phone: Smartphone, tablet: Tablet, computer: Monitor, unknown: CircleHelp } as const;
const TZ = "Asia/Colombo";
const fmtTime = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(new Date(d));
const fmtShort = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: TZ }).format(new Date(d));
const dayKey = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
/** Each person's card has its own colour, the same one every time (picked from the login). */
const CARD_COLORS = [
  { border: "border-indigo-200", head: "bg-indigo-50", avatar: "bg-indigo-100 text-indigo-700" },
  { border: "border-teal-200", head: "bg-teal-50", avatar: "bg-teal-100 text-teal-700" },
  { border: "border-pink-200", head: "bg-pink-50", avatar: "bg-pink-100 text-pink-700" },
  { border: "border-amber-200", head: "bg-amber-50", avatar: "bg-amber-100 text-amber-700" },
  { border: "border-sky-200", head: "bg-sky-50", avatar: "bg-sky-100 text-sky-700" },
  { border: "border-lime-200", head: "bg-lime-50", avatar: "bg-lime-100 text-lime-700" },
  { border: "border-violet-200", head: "bg-violet-50", avatar: "bg-violet-100 text-violet-700" },
  { border: "border-rose-200", head: "bg-rose-50", avatar: "bg-rose-100 text-rose-700" },
] as const;
const colorOf = (login: string) => CARD_COLORS[[...login].reduce((n, c) => n + c.charCodeAt(0), 0) % CARD_COLORS.length]!;

type Detail = Partial<DeviceInfo> & { sid?: string; expiresAt?: string };

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAction("audit.view");
  const sp = await searchParams;
  const q = param(sp, "q");
  const show = param(sp, "show");
  const page = pageOf(sp);
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  await connectDb();
  const [accounts, staff] = await Promise.all([User.find({}).select("username fullName active role").lean(), Employee.find({}).select("username name").lean()]);
  const names = new Map<string, string>(staff.filter((s) => s.name).map((s) => [s.username, s.name]));
  for (const u of accounts) if (u.fullName) names.set(u.username, u.fullName);
  // A search finds a person by name or login, as well as the action.
  const person = accounts.some((u) => u.username === param(sp, "person")) ? param(sp, "person") : "";
  const nameHits = rx ? accounts.map((u) => u.username).filter((login) => rx.test(login) || rx.test(names.get(login) ?? "")) : [];
  const picked = SHOW[show];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const all = param(sp, "all") === "1";
  let from = ISO.test(param(sp, "from")) ? param(sp, "from") : "";
  const to = ISO.test(param(sp, "to")) ? param(sp, "to") : "";
  const now = new Date();
  const todayKey = dayKey(now);
  // The log opens on today. "Show all dates" (or a From / To date) shows older entries too.
  if (!all && !from && !to) from = todayKey;
  const between: Record<string, Date> = {};
  if (from) between.$gte = new Date(`${from}T00:00:00+05:30`);
  if (to) between.$lte = new Date(`${to}T23:59:59.999+05:30`);
  const filter = { action: { $ne: "stores.saved", ...(picked ? { $regex: picked.rx } : {}) }, ...(person ? { actor: person } : {}), ...(rx ? { $or: [{ actor: rx }, { actor: { $in: nameHits } }, { action: rx }] } : {}),
    // A sign-out that belongs to a sign-in is shown on that sign-in's row, not as a row of its own.
    $nor: [{ action: "logout", "detail.sid": { $exists: true, $ne: "" } }],
    $and: [{ $or: [{ action: { $not: /^(login|logout)/ } }, { createdAt: { $gte: LOG_STARTS } }] }],
    ...(from || to ? { createdAt: between } : {}) };
  const todayStart = new Date(Math.max(new Date(`${todayKey}T00:00:00+05:30`).getTime(), LOG_STARTS.getTime()));

  const [rows, todayLogins, failedToday, openLogins] = await Promise.all([
    Audit.find(filter).sort({ createdAt: -1 }).limit(ALL_LIMIT).lean(),
    Audit.find({ action: "login.ok", createdAt: { $gte: todayStart } }).sort({ createdAt: 1 }).select("actor detail createdAt").lean(),
    Audit.countDocuments({ action: { $in: ["login.failed", "login.denied"] }, createdAt: { $gte: todayStart } }),
    Audit.find({ action: "login.ok", createdAt: { $gte: new Date(Math.max(now.getTime() - 8 * 86_400_000, LOG_STARTS.getTime())) }, "detail.expiresAt": { $gt: now.toISOString() } }).select("actor detail").lean(),
  ]);

  // Which sign-ins have a matching sign-out: for the rows on this page, and for "signed in right now".
  const sids = [...new Set([...rows, ...openLogins, ...todayLogins].map((r) => (r.detail as Detail | undefined)?.sid).filter((s): s is string => Boolean(s)))];
  const outs = sids.length ? await Audit.find({ action: "logout", "detail.sid": { $in: sids } }).select("detail createdAt").lean() : [];
  const outAt = new Map(outs.map((o) => [(o.detail as Detail).sid ?? "", o.createdAt]));
  const nowIn = new Set(openLogins.filter((r) => !outAt.has((r.detail as Detail).sid ?? "")).map((r) => r.actor));

  // Everyone who has a login gets a card (even with nothing today), the people with the newest activity first. With a search or a filter only the people it matches are shown.
  type Row = (typeof rows)[number];
  const byPerson = new Map<string, Row[]>();
  for (const row of rows) byPerson.set(row.actor, [...(byPerson.get(row.actor) ?? []), row]);
  const active = accounts.filter((u) => u.active);
  const everyone: [string, Row[]][] = [...byPerson.entries()];
  if (!picked) {
    const rest = active.filter((u) => !byPerson.has(u.username) && (!q || nameHits.includes(u.username))).sort((x, y) => x.username.localeCompare(y.username));
    for (const u of rest) everyone.push([u.username, []]);
  }
  // One person picked from the list: only that card.
  if (person) everyone.splice(0, everyone.length, [person, byPerson.get(person) ?? []]);
  const total = everyone.length;
  const shown = page === 0 ? everyone : everyone.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const deviceOf = (d: Detail) => (d.kind ? [KIND_LABEL[d.kind], d.os, d.browser].filter(Boolean).join(" · ") : "");
  const repeated = (action: string) => action === "login.denied" || action === "login.failed";

  // Who signed in today (this working day), whatever date range is chosen below. It starts again each day.
  const todayBy = new Map<string, typeof todayLogins>();
  for (const r of todayLogins) todayBy.set(r.actor, [...(todayBy.get(r.actor) ?? []), r]);
  const signedIn = [...todayBy.entries()].map(([actor, list]) => {
    const last = list[list.length - 1]!;
    const d = (last.detail ?? {}) as Detail;
    const clicked = d.sid ? outAt.get(d.sid) : undefined;
    const timedOut = d.sid && d.expiresAt && new Date(d.expiresAt) <= now ? d.expiresAt : null;
    return { actor, first: list[0]!.createdAt, d, open: nowIn.has(actor), out: clicked ?? timedOut, auto: !clicked && Boolean(timedOut) };
  });
  const notYet = isWeekend(todayKey) ? [] : active.filter((u) => u.role !== "superadmin" && !todayBy.has(u.username)).map((u) => names.get(u.username) ?? u.username).sort((x, y) => x.localeCompare(y));
  const off = accounts.length - active.length;
  const tiles = [
    { label: "People with a login", value: active.length, hint: off ? `${off} switched off` : "all active", color: "border-sky-200 bg-sky-50 text-sky-700" },
    { label: "Signed in right now", value: nowIn.size, hint: nowIn.size === 1 ? "person" : "people", color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    { label: "Signed in today", value: todayBy.size, hint: todayBy.size === 1 ? "person" : "people", color: "border-indigo-200 bg-indigo-50 text-indigo-700" },
    { label: "Failed or blocked today", value: failedToday, hint: "sign-in attempts", color: failedToday ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-600" },
  ];

  return (
    <>
      <PageHeader title="Activity log" subtitle="Sign-ins and sign-outs with the device, approvals, deletions and blocked actions. Entries are kept for 90 days." />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={`rounded-2xl border p-4 ${t.color}`}>
            <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{t.label}</p>
            <p className="mt-1 text-3xl font-extrabold leading-none">{t.value}</p>
            <p className="mt-1 text-xs opacity-80">{t.hint}</p>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted">{from || to ? `Showing ${from ? fmtShort(`${from}T12:00:00Z`) : "the start"}${to ? ` to ${fmtShort(`${to}T12:00:00Z`)}` : from === todayKey ? " (today)" : " onwards"}.` : "Showing all dates."}</p>
        {all ? <Link prefetch={false} href="?" className="font-semibold text-brand-700 hover:underline">Back to today</Link> : <Link prefetch={false} href="?all=1" className="font-semibold text-brand-700 hover:underline">Show all dates</Link>}
      </div>
      <SearchBar q={q} placeholder="Search by name, login or action" keep={all ? { all: "1" } : {}} range={{ from: all && !from ? "" : from, to }} filters={[
        { name: "show", label: "Everything", value: picked ? show : "", options: Object.entries(SHOW).map(([value, s]) => ({ value, label: s.label })) },
        { name: "person", label: "All people", value: person, options: active.map((u) => ({ value: u.username, label: `${names.get(u.username) ?? u.username} (${u.username})` })).sort((x, y) => x.label.localeCompare(y.label)) },
      ]} />
      <section className="mb-5 rounded-2xl border border-line bg-white p-4 shadow-[0_8px_24px_rgba(28,33,66,0.12),0_2px_6px_rgba(28,33,66,0.08)]">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold">Signed in today <span className="text-sm font-medium text-muted">· {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${todayKey}T12:00:00Z`))}</span></h2>
          <p className="text-sm font-semibold text-muted">{todayBy.size} {todayBy.size === 1 ? "person" : "people"}{isWeekend(todayKey) ? " · weekend" : ""}</p>
        </div>
        {signedIn.length === 0 ? (
          <p className="rounded-xl bg-canvas px-4 py-5 text-center text-sm text-muted">Nobody has signed in yet today.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {signedIn.map((p) => {
              const color = colorOf(p.actor);
              const nm = names.get(p.actor) ?? p.actor;
              const Icon = ICONS[p.d.kind ?? "unknown"];
              return (
                <li key={p.actor} className={`rounded-xl border px-3 py-2.5 ${color.border} ${color.head}`}>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${color.avatar}`}>{nm.charAt(0).toUpperCase()}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{nm}</p>
                      <p className="flex items-center gap-1.5 truncate text-xs text-muted"><Icon className="h-3.5 w-3.5 shrink-0" />{deviceOf(p.d) || "Device not recorded"}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-1.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Signed in</p>
                      <p className="text-sm font-extrabold tabular-nums">{fmtTime(p.first)}</p>
                    </div>
                    {p.open ? <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-bold text-success">In now</span> : p.out && !p.auto ? <span className="rounded-full bg-warning-soft px-2.5 py-1 text-[11px] font-bold text-warning">Signed out {fmtTime(p.out)}</span> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {notYet.length > 0 && (
          <p className="mt-3 text-sm text-muted"><span className="font-semibold text-ink">Not signed in yet ({notYet.length}):</span> {notYet.join(", ")}</p>
        )}
      </section>
      {shown.length === 0 ? (
        <EmptyState title="Nothing here yet" text="Activity will show up as people use the CRM." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map(([actor, list]) => {
            const name = names.get(actor) ?? actor;
            // The same blocked or failed attempt, one after another from the same device, is one line with a count.
            const items: { row: Row; count: number; first: Date }[] = [];
            for (const row of list) {
              const prev = items[items.length - 1];
              if (prev && repeated(row.action) && prev.row.action === row.action && deviceOf((prev.row.detail ?? {}) as Detail) === deviceOf((row.detail ?? {}) as Detail)) { prev.count += 1; prev.first = row.createdAt; }
              else items.push({ row, count: 1, first: row.createdAt });
            }
            const sessions = list.filter((r) => r.action === "login.ok").length;
            const blocked = items.filter((i) => repeated(i.row.action)).reduce((n, i) => n + i.count, 0);
            const color = colorOf(actor);
            const day = (d: Date) => (dayKey(d) === todayKey ? "" : `${fmtShort(d)}, `);
            return (
              <section key={actor} className={`flex h-96 flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_8px_24px_rgba(28,33,66,0.16),0_2px_6px_rgba(28,33,66,0.10)] ${color.border}`}>
                <header className={`flex shrink-0 flex-wrap items-center gap-3 border-b ${color.border} ${color.head} px-4 py-3`}>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${color.avatar}`}>{name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold leading-tight">{name}</p>
                    <p className="text-xs text-muted">{name !== actor ? `${actor} · ` : ""}{sessions} {sessions === 1 ? "session" : "sessions"}{blocked ? ` · ${blocked} blocked or failed` : ""}</p>
                  </div>
                  {nowIn.has(actor) && <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">Signed in now</span>}
                </header>
                <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
                  {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No activity in this range.</li>}
                  {items.map(({ row, count, first }) => {
                    const d = (row.detail ?? {}) as Detail;
                    const Icon = ICONS[d.kind ?? "unknown"];
                    const device = deviceOf(d);
                    let note: { text: string; cls: string } | null = null;
                    if (row.action === "login.ok" && d.sid) {
                      const out = outAt.get(d.sid);
                      const length = (end: Date | string) => ` · ${duration(Math.max(0, Math.round((new Date(end).getTime() - new Date(row.createdAt).getTime()) / 60000)))}`;
                      if (out) note = { text: `Signed out ${fmtTime(out)}${length(out)}`, cls: "text-ink" };
                      else if (d.expiresAt && new Date(d.expiresAt) <= now) note = { text: `Signed out automatically ${fmtTime(d.expiresAt)}, ${fmtShort(d.expiresAt)}${length(d.expiresAt)}`, cls: "text-warning" };
                      else note = { text: "Still signed in", cls: "text-success" };
                    }
                    const when = count > 1 ? `${day(first)}${fmtTime(first)} – ${fmtTime(row.createdAt)}` : row.action === "login.ok" && d.sid ? `Signed in ${day(row.createdAt)}${fmtTime(row.createdAt)}` : `${day(row.createdAt)}${fmtTime(row.createdAt)}`;
                    return (
                      <li key={String(row._id)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 text-sm">
                        <div className="min-w-0">
                          <Badge tone={tone(row.action)}>{readable(row.action)}{count > 1 ? ` ×${count}` : ""}</Badge>
                          {device && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Icon className="h-3.5 w-3.5 shrink-0" />{device}</p>}
                        </div>
                        <div className="ml-auto text-right">
                          <p className="font-semibold tabular-nums">{when}</p>
                          {note && <p className={`text-xs font-medium ${note.cls}`}>{note.text}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {rows.length >= ALL_LIMIT && <p className="mt-3 text-xs text-muted">Only the newest {ALL_LIMIT} entries are shown. Pick a shorter date range to see the rest.</p>}
      <Pagination page={page} total={total} query={{ q, show: picked ? show : "", person, from: param(sp, "from"), to, all: all ? "1" : "" }} />
    </>
  );
}
