export const ROLES = ["superadmin", "pm", "marketing", "sales", "employee"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: "Super Admin",
  pm: "Project Manager",
  marketing: "Marketing",
  sales: "Sales",
  employee: "Employee",
};

const PREFIX: Record<Role, string> = { superadmin: "SA", pm: "PM", marketing: "MD", sales: "SD", employee: "EMP" };

export const USERNAME_PATTERN = /^(SA|PM|MD|SD|EMP|HR)_\d{3}$/;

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
  "packages.view": ["superadmin", "sales"],
  "own.view": ["superadmin"],
  "special.manage": ["superadmin"],
  "payments.record": ["sales", "superadmin"],
  "sales.targets": ["superadmin"],
  "targets.own": ["sales"],
  "targets.view": ["superadmin", "sales"],
  "leads.manage": ["superadmin", "sales"],
  "leads.delete": ["superadmin"],
  "leads.export": ["superadmin"],
  "payments.export": ["superadmin"],
  "payments.submit": ["sales"],
  "payments.approve": ["superadmin"],
  "quotations.manage": ["superadmin", "sales"],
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
  "company.view": ["superadmin", "pm", "marketing", "sales", "employee"],
  "company.take": ["pm", "marketing", "sales", "employee"],
  "company.manage": ["superadmin"],
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof ACTIONS;

/** What an HR login (HR_001) can do on top of a normal employee. */
const HR_ACTIONS: readonly Action[] = ["hrms.manage", "payroll.manage", "expenses.manage"];

export function can(role: Role, action: Action, hr = false): boolean {
  if (hr && role === "employee" && HR_ACTIONS.includes(action)) return true;
  return (ACTIONS[action] as readonly Role[]).includes(role);
}

/** Sales see only their own leads, quotations and payments; the Super Admin sees everything. */
export function ownerScope(user: { role: Role; username: string }): Record<string, string> {
  return user.role === "sales" ? { owner: user.username } : {};
}
