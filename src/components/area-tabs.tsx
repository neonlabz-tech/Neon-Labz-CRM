"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ICONS } from "@/components/sidebar";
import { SubNav } from "@/components/ui/subnav";
import { activeItem, type NavGroup } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** One colour for each button on the Dashboard: soft while closed, strong while open. */
const COLOURS = [
  { off: "border-[#dcc8fb] bg-[#f1e8ff] text-[#6420cc]", on: "border-[#6420cc] bg-[#6420cc] text-white shadow-md" },
  { off: "border-[#bfe8d6] bg-[#e5f7ef] text-[#0b7a55]", on: "border-[#0b7a55] bg-[#0b7a55] text-white shadow-md" },
  { off: "border-[#c9dcf7] bg-[#e4eefc] text-[#1857b8]", on: "border-[#1857b8] bg-[#1857b8] text-white shadow-md" },
  { off: "border-[#fad5b5] bg-[#fdeede] text-[#b4540a]", on: "border-[#b4540a] bg-[#b4540a] text-white shadow-md" },
  { off: "border-[#b5e3ea] bg-[#e0f5f8] text-[#0b6e80]", on: "border-[#0b6e80] bg-[#0b6e80] text-white shadow-md" },
  { off: "border-[#f3e2a6] bg-[#fdf3cf] text-[#8a5f06]", on: "border-[#8a5f06] bg-[#8a5f06] text-white shadow-md" },
  { off: "border-[#f7c6dc] bg-[#fde7f1] text-[#b3246b]", on: "border-[#b3246b] bg-[#b3246b] text-white shadow-md" },
] as const;

/** Tabs of the sidebar area the person is in, shown above every page of that area. The Super Admin's Dashboard also has a button for each team. */
export function AreaTabs({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const params = useSearchParams();
  const item = activeItem(groups, path, params.get("own") === "1", params.get("pm") ?? "", params.get("work") === "1");
  if (!item) return null;
  const items = groups.flatMap((g) => g.items);
  const teams = items.filter((i) => i.inDashboard);
  const home = items.find((i) => i.href === "/dashboard");
  const inDashboard = teams.length > 0 && home && (item === home || item.inDashboard);
  return (
    <>
      {inDashboard && (
        <nav aria-label="Teams" className="mb-5 flex gap-2.5 overflow-x-auto p-1 lg:grid lg:grid-cols-7">
          {[home, ...teams].map((entry, i) => {
            const Icon = ICONS[entry.icon];
            const active = entry === item;
            const colour = COLOURS[i % COLOURS.length]!;
            // "Sales team (SD)" is shown as the name with its short code below.
            const [name = "", code = ""] = entry === home ? ["Overview", "Company"] : entry.label.replace(")", "").split(" (");
            return (
              <Link prefetch={false} key={entry.href} href={entry.href} aria-current={active ? "page" : undefined} className={cn("flex min-w-40 shrink-0 items-center gap-2.5 rounded-2xl border px-3 py-2.5 transition hover:-translate-y-0.5 hover:shadow-md lg:min-w-0", active ? colour.on : colour.off)}>
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", active ? "bg-white/20" : "bg-white shadow-sm")}><Icon className="h-4 w-4" /></span>
                <span className="min-w-0"><span className={cn("block text-[13px] font-bold leading-tight", !active && "text-ink")}>{name}</span><span className="block text-[11px] font-semibold opacity-80">{code}</span></span>
              </Link>
            );
          })}
        </nav>
      )}
      {item.tabs.length > 0 && <SubNav tabs={item.tabs} scope={item.scope} prefix />}
    </>
  );
}
