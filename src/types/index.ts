import type { Action, Role } from "@/lib/permissions";

export type SessionUser = {
  username: string;
  role: Role;
  fullName: string;
  email: string;
  mustChangePassword: boolean;
  /** An HR login (HR_001): an employee who can also open the HRM pages and Payroll. */
  hr: boolean;
  /** A team lead (ticked by the Super Admin): an employee who also plans milestones and tasks on their projects. */
  lead: boolean;
  /** The part of a project a team lead plans: Tech (software) or Marketing. */
  leadDepartment: "software" | "marketing";
  /** What the custom role given to this employee (People & logins) also lets them open, and its name. */
  extra: readonly Action[];
  accessRoleName: string;
};

export type ActionState = { ok: boolean; message: string; errors?: Record<string, string> };
export const idle: ActionState = { ok: false, message: "" };
