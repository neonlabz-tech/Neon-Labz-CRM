import type { Role } from "@/lib/permissions";

export type SessionUser = {
  username: string;
  role: Role;
  fullName: string;
  email: string;
  mustChangePassword: boolean;
  /** An HR login (HR_001): an employee who can also open the HRM pages and Payroll. */
  hr: boolean;
};

export type ActionState = { ok: boolean; message: string; errors?: Record<string, string> };
export const idle: ActionState = { ok: false, message: "" };
