import { Check, Crown, FolderKanban, Handshake, HeartHandshake, Lock, Medal, Pencil, Trophy } from "lucide-react";
import { AwardForm } from "@/components/company/award-form";
import { RaceForm } from "@/components/company/race-form";
import { DataTable } from "@/components/ui/data-table";
import { DialogButton } from "@/components/ui/dialog-button";
import { employeeOfTheMonth, isFirstNow, monthsWon, racers, raceSettings } from "@/lib/contribution-race";
import { monthLabel } from "@/lib/finance";
import { CLIENTS_AWARD, COMPANY_AWARD, PROJECTS_AWARD, RACE_WORTH, type Level } from "@/lib/race-levels";
import { cn, formatDay } from "@/lib/utils";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const reached = (levels: Level[], total: number) => levels.filter((l) => total >= l.need).length;

/** The line with one circle for each level: green ticks behind, the next one in purple, the rest locked. `under` is the small text below a name. */
function Track({ levels, total, under }: { levels: Level[]; total: number; under: (level: Level, index: number) => string }) {
  const at = reached(levels, total);
  const before = levels[at - 1]?.need ?? 0;
  const next = levels[at];
  // How far the line goes between the last unlocked circle and the next one.
  const part = next ? (total - before) / (next.need - before) : 0;
  return (
    <ol className="flex overflow-x-auto pb-2 pt-1">
      {levels.map((level, i) => {
        const open = i < at;
        const current = i === at;
        // Each circle draws the line on its left; the first one starts at the edge.
        const fill = open ? 100 : current ? Math.round(part * 100) : 0;
        return (
          <li key={level.name + i} aria-current={current ? "step" : undefined} className="relative flex min-w-[5.75rem] flex-1 flex-col items-center px-1 text-center">
            <span aria-hidden className="absolute right-1/2 top-[1.15rem] h-1.5 w-full overflow-hidden bg-[#e6e0f5]"><span className="block h-full bg-gradient-to-r from-[#873CFF] to-[#C412FC]" style={{ width: `${fill}%` }} /></span>
            <span className={cn("relative z-10 grid h-11 w-11 place-items-center rounded-full border-[3px]", open ? "border-white bg-success text-white shadow-md" : current ? "border-brand-500 bg-white text-brand-700 shadow-md ring-4 ring-brand-100" : "border-[#e6e0f5] bg-white text-[#a9a3bd]")}>
              {open ? <Check className="h-5 w-5" strokeWidth={3} /> : current ? <b className="text-sm">{i + 1}</b> : <Lock className="h-4 w-4" />}
            </span>
            <span className={cn("mt-2 text-xs font-bold leading-tight", open ? "text-success" : current ? "text-brand-700" : "text-muted")}>{level.name}</span>
            <span className="mt-0.5 text-[11px] text-muted">{under(level, i)}</span>
          </li>
        );
      })}
    </ol>
  );
}

const AWARD = {
  gold: "border-[#f3d27a] bg-gradient-to-br from-[#fff6dc] to-[#fde9b3] text-[#8a5f06]",
  purple: "border-[#cdb2f7] bg-gradient-to-br from-[#f6efff] to-[#e5d4ff] text-[#6420cc]",
  blue: "border-[#b6d1f6] bg-gradient-to-br from-[#edf4fe] to-[#d3e4fb] text-[#1857b8]",
  green: "border-[#a9e0c9] bg-gradient-to-br from-[#eafaf3] to-[#c9f0de] text-[#0b7a55]",
} as const;

function Award({ icon, title, text, open, won = "Unlocked", tone }: { icon: React.ReactNode; title: string; text: string; open: boolean; won?: string; tone: keyof typeof AWARD }) {
  return (
    <li className={cn("flex items-center gap-3 rounded-2xl border p-3", open ? `${AWARD[tone]} shadow-sm` : "border-dashed border-line bg-canvas text-muted")}>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", open ? "bg-white shadow-sm" : "bg-white text-[#a9a3bd]")}>{open ? icon : <Lock className="h-4 w-4" />}</span>
      <span className="min-w-0"><span className={cn("block text-sm font-bold leading-tight", open ? "text-ink" : "text-muted")}>{title}</span><span className="block text-xs">{open ? won : text}</span></span>
    </li>
  );
}

/** The contribution race on Company milestones. Everyone sees their own line and awards; the Super Admin sees where everybody is and sets the levels. */
export async function ContributionRace({ username, admin }: { username: string; admin: boolean }) {
  const { start, levels } = await raceSettings();
  const [everyone, best, first] = await Promise.all([racers(start), employeeOfTheMonth(), admin ? Promise.resolve(false) : isFirstNow(username)]);
  // Read after employeeOfTheMonth, which may just have saved this month's winner.
  const won = admin ? [] : await monthsWon(username);
  const me = everyone.find((r) => r.username === username);
  if (!admin && !me) return null;
  const total = me?.total ?? 0;
  const at = reached(levels, total);
  const next = levels[at];
  const active = everyone.filter((r) => r.total > 0);
  const furthest = active[0]?.total ?? 0;

  return (
    <section aria-label="Contribution race" className="mb-6 rounded-3xl border border-line bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="brand-gradient grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white"><Trophy className="h-5 w-5" /></span>
          <div>
            <h2 className="text-lg font-bold leading-tight">Contribution race</h2>
            <p className="text-sm text-muted">{admin ? `${count(active.length, "person").replace("persons", "people")} in the race${start ? ` · since ${formatDay(start)}` : ""}` : next ? <><b className="text-brand-700">{count(next.need - total, "point")}</b> more to unlock {next.name}</> : "All levels unlocked. Amazing!"}</p>
          </div>
        </div>
        {admin ? (
          <DialogButton large label="Edit levels" title="Contribution race" subtitle="Level names and points" headerIcon={<Pencil className="h-5 w-5" />} text="Edit levels"><RaceForm start={start} levels={levels} /></DialogButton>
        ) : (
          <p className="rounded-2xl bg-brand-50 px-4 py-2 text-right"><b className="block text-2xl font-extrabold leading-none text-brand-700">{total}</b><span className="text-xs text-muted">points</span></p>
        )}
      </div>

      <Track levels={levels} total={admin ? furthest : total} under={(level) => (admin ? `${count(everyone.filter((r) => r.total >= level.need).length, "person").replace("persons", "people")}` : count(level.need, "point"))} />
      <p className="mt-3 text-xs text-muted">Project task = {count(RACE_WORTH.task, "point")} · Company task = {count(RACE_WORTH.company, "point")} · New client = {count(RACE_WORTH.client, "point")}</p>

      {(best.winner || admin) && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#44208f] to-[#6e46c9] px-4 py-3 text-white">
          <Crown className="h-6 w-6 shrink-0 text-[#FDE68A]" />
          <span className="min-w-0"><span className="block text-xs text-white/80">Employee of the Month · {monthLabel(best.month)}</span><b className="block truncate">{best.winner ? `${best.winner.name}${best.winner.username === username ? " (You)" : ""}` : "Nobody yet"}</b></span>
          {admin && (
            <span className="ml-auto text-ink">
              <DialogButton label="Change winner" title="Employee of the Month" subtitle={monthLabel(best.month)} headerIcon={<Crown className="h-5 w-5" />} text="Change"><AwardForm month={best.month} username={best.winner?.username ?? ""} people={[...everyone].sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ username: r.username, name: r.name }))} /></DialogButton>
            </span>
          )}
        </div>
      )}

      {!admin && me && (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Awards">
          <Award tone="gold" icon={<Medal className="h-5 w-5" />} title="1st Place" text="Be 1st in the ranking" open={first} won="You are 1st now" />
          <Award tone="purple" icon={<Crown className="h-5 w-5" />} title="Employee of the Month" text="Finish a month in 1st" open={won.length > 0} won={won.length > 1 ? `Won ${won.length} times` : `Won ${monthLabel(won[0] ?? best.month)}`} />
          {me.sales
            ? <Award tone="blue" icon={<Handshake className="h-5 w-5" />} title="Client Winner" text={`${me.clients} of ${CLIENTS_AWARD} clients`} open={me.clients >= CLIENTS_AWARD} />
            : <Award tone="blue" icon={<FolderKanban className="h-5 w-5" />} title="Project Hero" text={`${me.projects} of ${PROJECTS_AWARD} projects`} open={me.projects >= PROJECTS_AWARD} />}
          <Award tone="green" icon={<HeartHandshake className="h-5 w-5" />} title="Team Spirit" text={`${me.company} of ${COMPANY_AWARD} company tasks`} open={me.company >= COMPANY_AWARD} />
        </ul>
      )}

      {admin && active.length > 0 && (
        <div className="mt-5 max-h-[28rem] overflow-y-auto">
          <DataTable
            rows={active}
            rowKey={(r) => r.username}
            numberFrom={0}
            compact
            columns={[
              { header: "Person", cell: (r) => <span>{r.name} <span className="font-normal text-muted">· {r.username}</span></span> },
              { header: "Level", cell: (r) => { const got = levels[reached(levels, r.total) - 1]; return got ? <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{got.name}</span> : "—"; } },
              { header: "Points", cell: (r) => <b>{r.total}</b>, center: true },
              { header: "Project tasks", cell: (r) => r.tasks, center: true },
              { header: "Projects", cell: (r) => r.projects, center: true },
              { header: "Company tasks", cell: (r) => r.company, center: true },
              { header: "Clients", cell: (r) => r.clients, center: true },
            ]}
          />
        </div>
      )}
    </section>
  );
}
