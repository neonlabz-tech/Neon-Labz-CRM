import type { Action } from "./permissions";

/**
 * The pages a custom role can open, ticked by the Super Admin (People & logins). Each page opens through the action it already uses,
 * so a custom role is an employee who is also allowed those pages, with everything that page lets a person do.
 * People & logins (user management) is never in this list: only the Super Admin can give access.
 */
export const PAGE_ACCESS = [
  { group: "Projects & team", key: "projects", label: "Projects & Milestones", actions: ["projects.view"] },
  { group: "Projects & team", key: "sprints", label: "Sprints", actions: ["sprints.view"] },
  { group: "Projects & team", key: "team", label: "Team monitor", actions: ["team.monitor"] },
  { group: "Projects & team", key: "issues", label: "Issues", actions: ["issues.manage"] },
  { group: "Projects & team", key: "reports", label: "Project reports", actions: ["reports.manage"] },
  { group: "Projects & team", key: "tasks", label: "Tasks board (plan tasks)", actions: ["projects.manage"] },
  { group: "Projects & team", key: "teamscores", label: "Team scores", actions: ["teamlead.view"] },
  { group: "Projects & team", key: "marketing", label: "Marketing plans & reports", actions: ["marketing.view"] },
  { group: "Projects & team", key: "marketingedit", label: "Marketing plans & reports (edit)", actions: ["marketing.manage"] },
  { group: "Projects & team", key: "content", label: "Content Tracker", actions: ["content.track"] },
  { group: "Projects & team", key: "companytasks", label: "Company milestones (manage)", actions: ["company.manage"] },
  { group: "Sales & clients", key: "leads", label: "Leads", actions: ["leads.manage"] },
  { group: "Sales & clients", key: "leadsedit", label: "Leads (delete & export)", actions: ["leads.delete", "leads.export"] },
  { group: "Sales & clients", key: "quotations", label: "Quotations", actions: ["quotations.manage"] },
  { group: "Sales & clients", key: "clients", label: "Clients", actions: ["clients.view"] },
  { group: "Sales & clients", key: "special", label: "Special clients", actions: ["special.manage"] },
  { group: "Sales & clients", key: "packages", label: "Packages", actions: ["packages.view", "packages.manage"] },
  { group: "Sales & clients", key: "salesadmin", label: "Sales overview, reports, team, commission & settings", actions: ["sales.targets"] },
  { group: "Sales & clients", key: "payments", label: "Payments", actions: ["payments.submit", "payments.record", "payments.export"] },
  { group: "Sales & clients", key: "owncl", label: "Own projects & client info", actions: ["own.view"] },
  { group: "Sales & clients", key: "targets", label: "Targets & Commission (own)", actions: ["targets.own", "targets.view"] },
  { group: "Sales & clients", key: "approvals", label: "Payment approvals", actions: ["payments.approve"] },
  { group: "Company & HR", key: "hrms", label: "HRMS (employees, leave, attendance)", actions: ["hrms.manage"] },
  { group: "Company & HR", key: "productivity", label: "Productivity ranking", actions: ["productivity.view"] },
  { group: "Company & HR", key: "finance", label: "Finance (revenue)", actions: ["finance.view"] },
  { group: "Company & HR", key: "payroll", label: "Payroll & expenses", actions: ["payroll.manage", "expenses.manage"] },
  { group: "Company & HR", key: "companyreports", label: "Company reports", actions: ["reports.company"] },
  { group: "Company & HR", key: "audit", label: "Activity log", actions: ["audit.view"] },
] as const satisfies readonly { group: string; key: string; label: string; actions: readonly Action[] }[];

export const PAGE_KEYS: readonly string[] = PAGE_ACCESS.map((p) => p.key);

/** The actions a set of ticked pages opens. */
export const actionsForPages = (keys: readonly string[]): Action[] => [...new Set(PAGE_ACCESS.filter((p) => keys.includes(p.key)).flatMap((p) => p.actions as readonly Action[]))];
