"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import { ChevronDown, Crown, HeartHandshake, Laptop, BadgeCheck, Bell, Briefcase, CalendarRange, ClipboardList, Activity, Bug, ChartColumn, Gauge, HandCoins, UsersRound, FolderKanban, ListChecks, ChevronsLeft, FileText, LayoutDashboard, LogOut, Menu, Package, PhoneCall, Search, ShieldCheck, UserCog, UserRound, StickyNote, Wallet, X } from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { LogoDecor } from "@/components/festive-decor";
import { logoutAction } from "@/server/auth-actions";
import { activeItem, type IconName, type NavGroup } from "@/lib/nav";

/** A bullseye with a dart, drawn like the other (Lucide) icons: 24-grid, 2px round strokes, current colour. */
function TargetArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="11" cy="13" r="8" />
      <circle cx="11" cy="13" r="4.5" />
      <circle cx="11" cy="13" r="0.6" />
      <path d="M11 13 L20.5 3.5" />
      <path d="M15.2 6.2 L17.8 8.8 M17.2 4.2 L19.8 6.8" />
    </svg>
  );
}

export const ICONS = {
  dashboard: LayoutDashboard, users: UserCog, audit: ShieldCheck, account: UserRound, leads: PhoneCall, quotes: FileText,
  search: Search, payments: Wallet, approvals: BadgeCheck, clients: Briefcase, packages: Package, projects: FolderKanban, work: ListChecks, info: ClipboardList, hrms: UsersRound, issues: Bug, reports: FileText, mreports: ChartColumn, productivity: Gauge, activity: Activity, finance: HandCoins, plans: CalendarRange, notifications: Bell, milestones: TargetArrow, freelance: Laptop, teamlead: Crown, hrteam: HeartHandshake, notes: StickyNote,
} satisfies Record<IconName, ComponentType<{ className?: string }>>;

type Props = { groups: NavGroup[]; /** Open work per page address, shown as a badge on the menu item. */ badges?: Record<string, number>; name: string; roleLabel: string; collapsedByDefault: boolean; bell: React.ReactNode };

export function Sidebar({ groups: everything, badges = {}, name, roleLabel, collapsedByDefault, bell }: Props) {
  const background = "bg-gradient-to-b from-[#1c2142] via-[#4b1fa8] to-[#1c2142]";
  const pathname = usePathname();
  const params = useSearchParams();
  const own = params.get("own") === "1";
  const found = activeItem(everything, pathname, own, params.get("pm") ?? "", params.get("work") === "1");
  // The teams are inside the Dashboard, so the Dashboard is lit while one of them is open.
  const groups = everything.map((g) => ({ ...g, items: g.items.filter((i) => !i.inDashboard) })).filter((g) => g.items.length > 0);
  const current = found?.inDashboard ? groups.flatMap((g) => g.items).find((i) => i.href === "/dashboard") : found;
  const [collapsed, setCollapsed] = useState(collapsedByDefault);
  const [open, setOpen] = useState(false);
  // Headings the person folded (kept in this browser). The group with the page they are on never stays hidden.
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nl_nav_folded") ?? "[]");
      // Reading the saved choice once, after the first paint, is what this effect is for.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setFolded(saved.filter((t): t is string => typeof t === "string"));
    } catch {
      // No saved choice: everything stays open.
    }
  }, []);
  function fold(title: string) {
    setFolded((now) => {
      const next = now.includes(title) ? now.filter((t) => t !== title) : [...now, title];
      try {
        localStorage.setItem("nl_nav_folded", JSON.stringify(next));
      } catch {
        // Not saved; it still works until the page is reloaded.
      }
      return next;
    });
  }

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `nl_sidebar=${next ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
  }

  const panel = (compact: boolean) => (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className={cn("relative flex items-center", compact ? "justify-center" : "justify-between px-2 pb-3 pt-1")}>
        {compact ? (
          <Image src="/mark-white.png" alt="NeonLabz" width={24} height={24} priority className="h-6 w-6" />
        ) : (
          <Image src="/logo-white.png" alt="NeonLabz" width={222} height={24} priority className="h-5 w-auto min-w-0 max-w-[calc(100%-2.5rem)] object-contain object-left lg:max-w-full" />
        )}
        <LogoDecor compact={compact} />
        <button onClick={() => setOpen(false)} className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 lg:hidden" aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>

      <nav className="sidebar-scroll flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Main">
        {groups.map((group, index) => (
          <div key={group.title} className={index > 0 ? "border-t-2 border-white/25 pt-3" : undefined}>
            {!compact && (
              <button
                type="button"
                onClick={() => fold(group.title)}
                aria-expanded={!folded.includes(group.title) || group.items.includes(current as never)}
                className="mb-2 mt-3 flex w-full items-center gap-2 rounded-lg border border-fuchsia-300/30 bg-gradient-to-r from-fuchsia-500/40 to-transparent px-3 py-1.5 text-left text-[13px] font-extrabold uppercase tracking-[0.16em] text-white shadow-sm hover:from-fuchsia-500/60"
              >
                <span aria-hidden className="h-2 w-2 rounded-full bg-fuchsia-300 shadow-[0_0_8px_2px_rgba(240,171,252,0.8)]" />
                <span className="flex-1">{group.title}</span>
                <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", folded.includes(group.title) && !group.items.includes(current as never) && "-rotate-90")} />
              </button>
            )}
            <ul className={cn("space-y-0.5", !compact && folded.includes(group.title) && !group.items.includes(current as never) && "hidden")}>
              {group.items.map((item) => {
                const Icon = ICONS[item.icon];
                
                const active = current === item;
                const count = item.match.map((m) => badges[m] ?? 0).find((n) => n > 0) ?? 0;
                return (
                  <li key={item.href}>
                    <Link
                      prefetch={false}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      title={compact ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-3 rounded-xl border-b border-white/5 px-3 py-2.5 text-[14px] font-medium transition-colors",
                        compact && "justify-center",
                        active ? "bg-white/[0.06] text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      {!compact && <span className="truncate">{item.label}</span>}
                      {count > 0 && !compact && (
                        <span className="ml-auto min-w-[1.5rem] rounded-full bg-fuchsia-500 px-2 py-0.5 text-center text-[11px] font-bold leading-none text-white shadow" title={item.href === "/notes" ? `${count} for today or late` : `${count} open to take`}>{count > 99 ? "99+" : count}</span>
                      )}
                      {count > 0 && compact && <span aria-hidden className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-fuchsia-500 ring-2 ring-[#2a1b6b]" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("flex items-center gap-3 rounded-2xl bg-white/10 p-2.5", compact && "flex-col")}>
        <span className="brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white">{initials(name)}</span>
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-white">{name}</p>
            <p className="truncate text-[13px] text-white/60">{roleLabel}</p>
          </div>
        )}
        <form action={logoutAction}>
          <button className="rounded-lg p-2 text-white/70 hover:bg-white/15 hover:text-white" aria-label="Sign out" title="Sign out"><LogOut className="h-4 w-4" /></button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-white/90 px-3 py-2.5 sm:px-4 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="shrink-0 rounded-lg p-2 hover:bg-brand-50" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
        <span className="relative flex min-w-0 shrink">
          <Image src="/logo.png" alt="NeonLabz" width={120} height={30} className="h-[23px] w-auto min-w-0 shrink object-contain object-left sm:h-7" />
          <LogoDecor compact={false} small />
        </span>
        <div className="shrink-0">{bell}</div>
      </header>

      {open && <div className="fixed inset-0 z-40 bg-ink/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside className={cn("fixed inset-y-0 left-0 z-50 w-60 shadow-xl transition-transform lg:hidden", background, open ? "translate-x-0" : "-translate-x-full")}>
        {panel(false)}
      </aside>

      <aside className={cn("relative hidden shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-[72px]" : "w-60")}>
        {/* The colour sits on the screen-high sticky box, so it stays the same however long the page is. */}
        <div className={cn("sticky top-0 h-screen", background)}>
          {panel(collapsed)}
          {/* Inside the sticky box, so the button stays beside the sidebar when the page scrolls. */}
          <button
            onClick={toggle}
            className="absolute -right-3 top-8 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-muted shadow hover:text-brand-700"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ChevronsLeft className={cn("h-3.5 w-3.5 transition-transform", collapsed && "rotate-180")} />
          </button>
        </div>
      </aside>
    </>
  );
}
