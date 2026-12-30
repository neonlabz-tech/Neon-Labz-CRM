import { can, type Action, type Role } from "./permissions";

export type IconName = "search" | "dashboard" | "users" | "audit" | "account" | "leads" | "quotes" | "payments" | "approvals" | "clients" | "packages" | "projects" | "work" | "info" | "plans" | "hrms" | "finance" | "issues" | "productivity" | "activity" | "reports" | "mreports" | "notifications" | "milestones" | "freelance" | "teamlead" | "hrteam" | "notes";
/** `scoped` tabs carry the area's team (PM or MD) so the page shows only that team's work. */
type Tab = { href: string; label: string; action?: Action; scoped?: boolean; hideFor?: Role[] };
/** One sidebar entry. Its tabs are shown at the top of every page inside it. */
type Area = {
  title: string; icon: IconName; action?: Action; own?: boolean; tabs: Tab[];
  /** The Super Admin's menu is grouped differently (Teams / Projects & Clients) so the many areas are easy to tell apart. */
  superGroup?: string; superRank?: number;
  /** For the Super Admin this area is opened from the Dashboard (the team buttons on top) and has no sidebar entry. */
  inDashboard?: boolean;
  /** Name shown in the sidebar when it differs from the title for some roles. */
  label?: (role: Role) => string;
  /** Only these roles see the area / these roles do not. */
  roles?: Role[]; hideFor?: Role[];
  /** The Super Admin's PM and MD areas show one team's work. */
  scope?: "PM" | "MD" | "OTHER" | "LEAD" | "HR";
};
type AreaGroup = { title: string; areas: Area[] };

export type NavItem = { href: string; label: string; icon: IconName; own: boolean; scope: "PM" | "MD" | "OTHER" | "LEAD" | "HR" | ""; match: string[]; tabs: { href: string; label: string; scoped: boolean }[]; /** Opened from the Dashboard instead of the sidebar. */ inDashboard: boolean };
export type NavGroup = { title: string; items: NavItem[] };

const GROUPS: AreaGroup[] = [
  { title: "Overview", areas: [{ title: "Dashboard", icon: "dashboard", tabs: [{ href: "/dashboard", label: "Dashboard" }] }] },
  {
    title: "Work",
    areas: [
      // Productivity (with Start / End my day) is the first entry of Work.
      { title: "Productivity", icon: "productivity", tabs: [{ href: "/productivity", label: "Productivity", action: "tasks.work" }] },
      // Everyone's own reminders; private, so there is no permission for it.
      { title: "My notes", icon: "notes", hideFor: ["superadmin"], tabs: [{ href: "/notes", label: "My notes" }] },
      {
        title: "Sales", icon: "leads", superGroup: "Overview", inDashboard: true, label: (role) => (role === "superadmin" ? "Sales team (SD)" : role === "saleshead" ? "Sales team" : "Sales"),
        tabs: [
          { href: "/sales-overview", label: "Overview", action: "sales.targets", hideFor: ["saleshead"] },
          { href: "/leads", label: "Leads", action: "leads.manage" },
          { href: "/quotations", label: "Quotations", action: "quotations.manage" },
          { href: "/payments", label: "Payments", action: "payments.submit" },
          { href: "/sales-payments", label: "Payments", action: "payments.team" },
          { href: "/approvals", label: "Approvals", action: "payments.approve" },
          { href: "/sales-reports", label: "Reports", action: "sales.targets" },
          { href: "/sales-team", label: "Team", action: "sales.targets" },
          { href: "/sales-commission", label: "Commission", action: "sales.targets" },
          { href: "/sales-settings", label: "Settings", action: "sales.targets" },
        ],
      },
      {
        title: "Targets & Commission", icon: "productivity",
        tabs: [
          { href: "/my-targets", label: "Targets & Commission", action: "targets.own" },
          { href: "/my-targets/history", label: "History", action: "targets.own" },
        ],
      },
      {
        title: "Projects", icon: "projects", hideFor: ["superadmin"],
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view" },
          { href: "/sprints", label: "Sprints", action: "sprints.view" },
          { href: "/milestones", label: "Milestones", action: "projects.view" },
          { href: "/tasks", label: "Tasks", action: "projects.manage" },
          { href: "/team", label: "Team", action: "team.monitor" },
          { href: "/team-scores", label: "Team scores", action: "teamlead.view" },
          { href: "/issues", label: "Issues", action: "issues.manage" },
          { href: "/reports", label: "Reports", action: "reports.manage" },
        ],
      },
      {
        title: "Software team (PM)", icon: "projects", roles: ["superadmin"], scope: "PM", superGroup: "Overview", inDashboard: true,
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view", scoped: true },
          { href: "/sprints", label: "Sprints", action: "sprints.view", scoped: true },
          { href: "/milestones", label: "Milestones", action: "projects.view", scoped: true },
          { href: "/tasks", label: "Tasks", action: "projects.manage", scoped: true },
          { href: "/team", label: "Team", action: "team.monitor", scoped: true },
          { href: "/issues", label: "Issues", action: "issues.manage", scoped: true },
          { href: "/reports", label: "Reports", action: "reports.manage", scoped: true },
        ],
      },
      {
        title: "Marketing team (MD)", icon: "info", roles: ["superadmin"], scope: "MD", superGroup: "Overview", inDashboard: true,
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view", scoped: true },
          { href: "/sprints", label: "Sprints", action: "sprints.view", scoped: true },
          { href: "/milestones", label: "Milestones", action: "projects.view", scoped: true },
          { href: "/tasks", label: "Tasks", action: "projects.manage", scoped: true },
          { href: "/team", label: "Team", action: "team.monitor", scoped: true },
          { href: "/issues", label: "Issues", action: "issues.manage", scoped: true },
          { href: "/marketing/info", label: "Client info", action: "marketing.view" },
          { href: "/marketing/plans", label: "Content plans", action: "marketing.view" },
          { href: "/marketing/reports", label: "Reports", action: "marketing.view" },
          { href: "/content-tracker", label: "Content Tracker", action: "content.tab" },
        ],
      },
      {
        title: "Other team (FL)", icon: "freelance", roles: ["superadmin"], scope: "OTHER", superGroup: "Overview", inDashboard: true,
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view", scoped: true },
          { href: "/sprints", label: "Sprints", action: "sprints.view", scoped: true },
          { href: "/milestones", label: "Milestones", action: "projects.view", scoped: true },
          { href: "/tasks", label: "Tasks", action: "projects.manage", scoped: true },
        ],
      },
      {
        title: "Team lead (TL)", icon: "teamlead", roles: ["superadmin"], scope: "LEAD", superGroup: "Overview", inDashboard: true,
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view", scoped: true },
          { href: "/sprints", label: "Sprints", action: "sprints.view", scoped: true },
          { href: "/milestones", label: "Milestones", action: "projects.view", scoped: true },
          { href: "/tasks", label: "Tasks", action: "projects.manage", scoped: true },
        ],
      },
      {
        title: "HR team (HR)", icon: "hrteam", roles: ["superadmin"], scope: "HR", superGroup: "Overview", inDashboard: true,
        tabs: [
          { href: "/projects", label: "Projects", action: "projects.view", scoped: true },
          { href: "/sprints", label: "Sprints", action: "sprints.view", scoped: true },
          { href: "/milestones", label: "Milestones", action: "projects.view", scoped: true },
          { href: "/tasks", label: "Tasks", action: "projects.manage", scoped: true },
        ],
      },
      {
        // Not in the Super Admin's menu any more; a custom role that was given "Own projects" keeps it. The pages still open with ?own=1.
        title: "Own projects", icon: "clients", own: true, hideFor: ["superadmin"],
        tabs: [
          { href: "/projects", label: "Projects", action: "own.view" },
          { href: "/leads", label: "Leads", action: "own.view" },
          { href: "/quotations", label: "Quotations", action: "own.view" },
          { href: "/clients", label: "Clients", action: "own.view" },
          { href: "/payments", label: "Payments", action: "own.view" },
          { href: "/marketing/info", label: "Client info", action: "own.view" },
          { href: "/marketing/plans", label: "Content plans", action: "own.view" },
          { href: "/marketing/reports", label: "Marketing reports", action: "own.view" },
        ],
      },
      {
        title: "Clients & content", icon: "info", hideFor: ["superadmin"],
        tabs: [
          { href: "/marketing/info", label: "Client info", action: "marketing.view" },
          { href: "/content-tracker", label: "Content Tracker", action: "content.sidebar" },
          { href: "/marketing/plans", label: "Content plans", action: "marketing.view" },
          { href: "/marketing/reports", label: "Reports", action: "marketing.view" },
          { href: "/marketing/progress", label: "Progress", action: "marketing.monitor" },
        ],
      },
      {
        title: "My projects & tasks", icon: "work",
        tabs: [
          { href: "/my-projects", label: "My projects", action: "tasks.work" },
          { href: "/my-work", label: "My tasks", action: "tasks.work" },
        ],
      },
      {
        // The Super Admin has these inside Clients; a custom role that was given only special clients keeps this entry.
        title: "Special Clients", icon: "users", action: "special.manage", hideFor: ["superadmin"],
        tabs: [
          { href: "/special-clients", label: "Clients" },
          { href: "/special-clients/quotations", label: "Quotations" },
          { href: "/special-clients/proposals", label: "Proposals" },
          { href: "/special-clients/srs", label: "SRS documents" },
          { href: "/special-clients/info", label: "Client info" },
        ],
      },
    ],
  },
  {
    title: "Company",
    areas: [
      { title: "Clients", icon: "clients", hideFor: ["superadmin"], tabs: [{ href: "/clients", label: "Clients", action: "clients.view" }] },
      // Every project of every team in one list; the team areas above show one team at a time.
      { title: "All projects", icon: "projects", roles: ["superadmin"], superGroup: "Projects & Clients", tabs: [{ href: "/all-projects", label: "All projects", action: "projects.view" }] },
      {
        // One place for every client of the Super Admin: the paying ones and the special (free) ones with their documents.
        title: "All clients", icon: "clients", roles: ["superadmin"], superGroup: "Projects & Clients",
        tabs: [
          { href: "/clients", label: "All clients", action: "clients.view" },
          { href: "/special-clients", label: "Special clients (free)", action: "special.manage" },
          { href: "/special-clients/quotations", label: "Special quotations", action: "special.manage" },
          { href: "/special-clients/proposals", label: "Special proposals", action: "special.manage" },
          { href: "/special-clients/srs", label: "Special SRS", action: "special.manage" },
          { href: "/special-clients/info", label: "Special client info", action: "special.manage" },
        ],
      },
      { title: "Packages", icon: "packages", superGroup: "Work", tabs: [{ href: "/packages", label: "Packages", action: "packages.view" }] },
      { title: "Finance", icon: "finance", superGroup: "Work", label: (role) => (role === "superadmin" ? "Finance" : "Payroll & expenses"), tabs: [{ href: "/finance", label: "Finance", action: "payroll.manage" }] },
      { title: "Company milestones", icon: "milestones", tabs: [{ href: "/company-tasks", label: "Company milestones", action: "company.view" }] },
    ],
  },
  {
    title: "HRMS",
    areas: [
      { title: "HRMS", icon: "hrms", tabs: [{ href: "/hrms", label: "HRMS", action: "hrms.manage" }] },
      { title: "People & logins", icon: "users", tabs: [{ href: "/users", label: "People & logins", action: "users.manage" }] },
      { title: "Productivity", icon: "productivity", tabs: [{ href: "/hrms/productivity", label: "Productivity", action: "productivity.view" }] },
    ],
  },
  {
    title: "Admin",
    areas: [
      { title: "Reports", icon: "mreports", superGroup: "Work", tabs: [{ href: "/company-reports", label: "Reports", action: "reports.company" }] },
      { title: "Extension requests", icon: "approvals", roles: ["superadmin"], superGroup: "HRMS", tabs: [{ href: "/extensions", label: "Extension requests" }] },
      { title: "Activity log", icon: "audit", superGroup: "HRMS", tabs: [{ href: "/audit", label: "Activity log", action: "audit.view" }] },
    ],
  },
  { title: "Account", areas: [{ title: "My notes", icon: "notes", roles: ["superadmin"], superGroup: "Overview", tabs: [{ href: "/notes", label: "My notes" }] }, { title: "Notifications", icon: "notifications", tabs: [{ href: "/notifications", label: "Notifications" }] }, { title: "History", icon: "activity", tabs: [{ href: "/activity", label: "History", action: "tasks.work" }] }, { title: "My account", icon: "account", tabs: [{ href: "/account", label: "My account" }] }] },
];

type Ranked = NavItem & { _g: string; _r: number };

export function navFor(role: Role, hr = false, lead = false, extra: readonly Action[] = []): NavGroup[] {
  const built = GROUPS.map((group) => ({
    title: group.title,
    items: group.areas.flatMap((area): Ranked[] => {
      // Employees, Project Managers and Marketing heads open on Productivity: they have no Dashboard entry (an HR login keeps it for the HR overview).
      if (area.title === "Dashboard" && !hr && (role === "employee" || role === "pm" || role === "marketing")) return [];
      if ((area.roles && !area.roles.includes(role)) || area.hideFor?.includes(role)) return [];
      const scope = area.scope ?? "";
      const tabs = area.tabs.filter((tab) => !tab.hideFor?.includes(role)).filter((tab) => !tab.action || can(role, tab.action, hr, lead, extra)).map(({ href, label, scoped }) => ({ href, label, scoped: Boolean(scoped) }));
      const first = tabs[0];
      if (!first || (area.action && !can(role, area.action, hr, lead, extra))) return [];
      const own = Boolean(area.own);
      const query = own ? "?own=1" : scope && first.scoped ? `?pm=${scope}` : "";
      return [{ href: `${first.href}${query}`, label: area.label?.(role) ?? area.title, icon: area.icon, own, scope, match: tabs.map((t) => t.href), tabs: tabs.length > 1 ? tabs : [], inDashboard: role === "superadmin" && Boolean(area.inDashboard), _g: (role === "superadmin" && area.superGroup) || group.title, _r: role === "superadmin" ? area.superRank ?? 0 : 0 }];
    }),
  }));
  // Everyone else keeps the plain groups. The Super Admin gets Teams (SD / PM / MD) and Clients (all, special, own) in one place each.
  const buckets = new Map<string, Ranked[]>();
  for (const item of built.flatMap((g) => g.items)) buckets.set(item._g, [...(buckets.get(item._g) ?? []), item]);
  return [...buckets].map(([title, items]) => ({
    title,
    items: items.sort((a, b) => a._r - b._r).map(({ _g, _r, ...item }) => (void _g, void _r, item)),
  }));
}

/**
 * The sidebar entry the person is in. The PM and MD areas of the Super Admin share some pages (Projects, Sprints, ...),
 * so the team in the address (pm=PM or pm=MD, or an account of that team) tells them apart.
 */
export function activeItem(groups: NavGroup[], path: string, own: boolean, pm: string, work = false): NavItem | undefined {
  // A project opened from My work (work=1) keeps My projects & tasks lit instead of jumping to the Projects area.
  if (work) {
    const mine = groups.flatMap((g) => g.items).find((i) => i.match.includes("/my-work"));
    if (mine) return mine;
  }
  const found = groups.flatMap((g) => g.items).filter((i) => i.own === own && i.match.some((m) => path === m || path.startsWith(`${m}/`)));
  // When one entry's address starts another's (/hrms and /hrms/productivity), the longer match wins.
  const depth = (i: NavItem) => Math.max(...i.match.filter((m) => path === m || path.startsWith(`${m}/`)).map((m) => m.length));
  const best = Math.max(0, ...found.map(depth));
  const hits = found.filter((i) => depth(i) === best);
  if (hits.length < 2) return hits[0];
  const scope = pm === "LEAD" ? "LEAD" : pm === "OTHER" || pm.startsWith("OTHER_") ? "OTHER" : pm === "HR" || pm.startsWith("HR_") ? "HR" : pm === "MD" || pm.startsWith("MD_") ? "MD" : pm === "PM" || pm.startsWith("PM_") ? "PM" : "";
  return hits.find((i) => i.scope === scope) ?? hits[0];
}
