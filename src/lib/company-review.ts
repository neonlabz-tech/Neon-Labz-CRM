import type { Role } from "./permissions";

/**
 * Who marks a company task Done: the Super Admin always. A software employee's task goes to the Project Manager, a marketing employee's to the
 * Marketing head. Tasks taken by a Project Manager, a Marketing head or a salesperson go to the Super Admin only.
 */
export function canReviewTask(viewer: Role, assignee: { role: Role; marketing: boolean; other?: boolean }): boolean {
  if (viewer === "superadmin") return true;
  // The "Other" team has no manager: only the Super Admin reviews their work.
  if (assignee.other) return false;
  if (assignee.role !== "employee") return false;
  if (viewer === "pm") return !assignee.marketing;
  if (viewer === "marketing") return assignee.marketing;
  return false;
}

/** The roles told when a task is ready for review. */
export function reviewerRoles(assignee: { role: Role; marketing: boolean; other?: boolean }): Role[] {
  const roles: Role[] = ["superadmin"];
  if (assignee.other) return roles;
  if (assignee.role === "employee") roles.push(assignee.marketing ? "marketing" : "pm");
  return roles;
}
