import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NotificationBell } from "@/components/notification-bell";
import { ScoreChip } from "@/components/score-chip";
import { AreaTabs } from "@/components/area-tabs";
import { HourlyCheer } from "@/components/hourly-cheer";
import { NoteReminder } from "@/components/notes/note-reminder";
import { NavProgress } from "@/components/nav-progress";
import { SeasonalGreeting } from "@/components/seasonal-greeting";
import { Sidebar } from "@/components/sidebar";
import { WorkTypesProvider } from "@/components/projects/task-type-select";
import { TopBar } from "@/components/top-bar";
import { requireUser } from "@/lib/auth";
import { openCompanyTasks } from "@/lib/company-open";
import { followUpNotice } from "@/lib/follow-up-notice";
import { workTypeSettings } from "@/lib/work-type-settings";
import { marketingKey } from "@/lib/work-types";
import { notesDue } from "@/lib/notes-due";
import { navFor } from "@/lib/nav";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { unseenProjectUpdates } from "@/lib/my-projects";

export default async function DashboardLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/change-password");
  // A salesperson gets today's follow-up count in their notifications the first time they open the CRM each day.
  // The follow-up notice and the open company task count are independent, so they run together.
  const [, openTasks, newWork, notes, work] = await Promise.all([
    user.role === "sales" || user.role === "superadmin" ? followUpNotice(user.username, user.role) : Promise.resolve(),
    openCompanyTasks(user.username, user.role),
    // New things on the person's projects (added to a milestone, a new task...) that they have not opened yet: a badge on "My projects & tasks".
    can(user.role, "tasks.work") ? unseenProjectUpdates(user) : Promise.resolve(0),
    notesDue(user.username),
    workTypeSettings(),
  ]);
  const collapsed = (await cookies()).get("nl_sidebar")?.value === "1";
  const groups = navFor(user.role, user.hr, user.lead, user.extra);
  // Company tasks this person can still take: a badge on "Company milestones" until they take one.
  const badges: Record<string, number> = { "/company-tasks": openTasks, "/my-projects": newWork, "/notes": notes.length };
  const name = user.fullName || user.username;
  const roleLabel = `${user.hr ? "HR" : user.lead ? "Team Lead" : user.accessRoleName || ROLE_LABEL[user.role]} · ${user.username}`;
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Colombo" }).format(new Date());
  return (
    <div className="min-h-screen lg:flex">
      <NavProgress />
      <SeasonalGreeting />
      <HourlyCheer name={name} />
      <NoteReminder notes={notes} />
      <Sidebar groups={groups} badges={badges} name={name} roleLabel={roleLabel} collapsedByDefault={collapsed} bell={<div className="flex items-center gap-1.5"><ScoreChip username={user.username} role={user.role} /><NotificationBell username={user.username} /></div>} />
      <div className="min-w-0 flex-1">
        <TopBar name={name} today={today} chip={<ScoreChip username={user.username} role={user.role} />} bell={<NotificationBell username={user.username} />} />
        <WorkTypesProvider value={{ me: user.username, people: work.people, types: work.types.map((t) => t.name), marketing: work.marketing.map((t) => ({ id: marketingKey(t), name: t.name })) }}>
        <main className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl"><AreaTabs groups={groups} />{children}</div>
          {modal}
        </main>
        </WorkTypesProvider>
      </div>
    </div>
  );
}
