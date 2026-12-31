export const ROLES = ["superadmin", "saleshead", "pm", "marketing", "sales", "employee"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: "Super Admin",
  saleshead: "Sales Head",
  pm: "Project Manager",
  marketing: "Marketing",
  sales: "Sales",
  employee: "Employee",
};

const PREFIX: Record<Role, string> = { superadmin: "SA", saleshead: "SH", pm: "PM", marketing: "MD", sales: "SD", employee: "EMP" };

export const USERNAME_PATTERN = /^(SA|SH|PM|MD|SD|EMP|HR)_\d{3}$/;

/** An HR login (HR_001) is a normal employee account that can also open the HRM pages and Payroll. */
export const isHr = (username: string) => /^HR_\d{3}$/i.test(username.trim());

export function roleFromUsername(username: string): Role | null {
  const value = username.trim().toUpperCase();
  if (!USERNAME_PATTERN.test(value)) return null;
  if (value.startsWith("HR_")) return "employee";
  return ROLES.find((role) => value.startsWith(`${PREFIX[role]}_`)) ?? null;
}

export function usernameFor(role: Role, number: number) {
  return `${PREFIX[role]}_${String(number).padStart(3, "0")}`;
}

export const ACTIONS = {
  "users.manage": ["superadmin"],
  "audit.view": ["superadmin"],
  "reports.company": ["superadmin"],
  "finance.view": ["superadmin"],
  /** Payroll only. An HR login gets this through HR_ACTIONS below. */
  "payroll.manage": ["superadmin"],
  /** Expenses: the Super Admin sees them all; an HR login (through HR_ACTIONS below) only adds and sees their own. */
  "expenses.manage": ["superadmin"],
  "hrms.manage": ["superadmin"],
  /** Everyone's productivity ranking (HRM > Productivity). The Super Admin only; an HR login does not get it. */
  "productivity.view": ["superadmin"],
  "packages.manage": ["superadmin"],
  "packages.view": ["superadmin", "saleshead", "sales"],
  "own.view": ["superadmin"],
  "special.manage": ["superadmin"],
  "payments.record": ["sales", "superadmin"],
  /** The whole sales team: overview, reports, each person's target, rate and commission. */
  "sales.targets": ["superadmin", "saleshead"],
  /** The Sales Head's own percentage: only the Super Admin sets it. */
  "saleshead.rate": ["superadmin"],
  /** The start and end day of the company sales target. */
  "sales.deadline": ["superadmin"],
  /** The team's payments, to look at only. Approving them stays with the Super Admin (payments.approve). */
  "payments.team": ["saleshead"],
  "targets.own": ["sales"],
  "targets.view": ["superadmin", "saleshead", "sales"],
  "leads.manage": ["superadmin", "saleshead", "sales"],
  "leads.delete": ["superadmin"],
  "leads.export": ["superadmin"],
  "payments.export": ["superadmin"],
  "payments.submit": ["sales"],
  "payments.approve": ["superadmin"],
  "quotations.manage": ["superadmin", "saleshead", "sales"],
  "clients.view": ["superadmin", "pm", "marketing"],
  "clients.delete": ["superadmin"],
  "projects.view": ["superadmin", "pm", "marketing"],
  "projects.manage": ["superadmin", "pm", "marketing"],
  "marketing.manage": ["superadmin", "marketing"],
  "marketing.view": ["superadmin", "pm", "marketing"],
  "marketing.monitor": ["pm"],
  "content.track": ["superadmin", "marketing"],
  "content.sidebar": ["marketing"],
  "content.tab": ["superadmin"],
  "issues.manage": ["superadmin", "pm", "marketing"],
  "reports.manage": ["superadmin", "pm"],
  "tasks.work": ["employee", "pm", "marketing"],
  /** Company tasks belong to nobody until someone takes them. */
  "company.view": ["superadmin", "saleshead", "pm", "marketing", "sales", "employee"],
  "company.take": ["saleshead", "pm", "marketing", "sales", "employee"],
  "company.manage": ["superadmin"],
  /** These four are the project actions a team lead (see TEAM_LEADS) must not get, so they have their own names: same people as "projects.manage". */
  "team.monitor": ["superadmin", "pm", "marketing"],
  "meetings.manage": ["superadmin", "pm", "marketing"],
  "projects.team": ["superadmin", "pm", "marketing"],
  "sprints.view": ["superadmin", "pm", "marketing"],
  /** The software team scores page. Nobody has it by role; a team lead gets it through LEAD_ACTIONS. */
  "teamlead.view": [],
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof ACTIONS;

/** What an HR login (HR_001) can do on top of a normal employee. */
const HR_ACTIONS: readonly Action[] = ["hrms.manage", "payroll.manage", "expenses.manage"];

/**
 * A team lead is a normal employee who also plans milestones, deadlines, who is on a milestone, and tasks on the projects they are on.
 * The Super Admin ticks it per person in People & logins (it is temporary: untick it and they are a normal employee again).
 * Logins listed here are team leads that cannot be unticked; it is empty on purpose.
 */
export const TEAM_LEADS: readonly string[] = [];
export const isTeamLead = (username: string) => TEAM_LEADS.includes(username.trim().toUpperCase());
const LEAD_ACTIONS: readonly Action[] = ["projects.view", "projects.manage", "teamlead.view"];

export function can(role: Role, action: Action, hr = false, lead = false, extra: readonly Action[] = []): boolean {
  if (role === "employee" && extra.includes(action)) return true;
  if (hr && role === "employee" && HR_ACTIONS.includes(action)) return true;
  if (lead && role === "employee" && LEAD_ACTIONS.includes(action)) return true;
  return (ACTIONS[action] as readonly Role[]).includes(role);
}

/** The people who work with the whole sales team's leads and quotations, not only their own. */
export const seesSalesTeam = (role: Role) => role === "superadmin" || role === "saleshead";

/** A Super Admin's private leads (Own projects). A lead without an `own` value is older than that field and counts as private. */
export const PRIVATE_LEADS: Record<string, unknown> = { $nor: [{ owner: /^SA_/, own: { $ne: false } }] };

/** Sales see only their own leads, quotations and payments; the Sales Head sees every lead but the Super Admin's private ones; the Super Admin sees everything. */
export function ownerScope(user: { role: Role; username: string }): Record<string, unknown> {
  if (user.role === "sales") return { owner: user.username };
  return user.role === "saleshead" ? { ...PRIVATE_LEADS } : {};
}
