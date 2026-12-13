export const MEMBER_TYPES = [
  { id: "admin", label: "Admin" },
  { id: "team", label: "Team member" },
] as const;
export const DEPARTMENT_KINDS = [
  { role: "pm", label: "Project manager", prefix: "PM" },
  { role: "marketing", label: "Marketing admin", prefix: "MD" },
  { role: "sales", label: "Sales admin", prefix: "SD" },
  /** The admin of this department signs in as HR_001: an employee who can also open the HRM pages and Payroll. Only the Super Admin can add them. */
  { role: "hr", label: "HR admin", prefix: "HR" },
  /** A team with no admin sign-in: everyone in it is a normal employee, and only the Super Admin manages their work. */
  { role: "other", label: "Other (no admin)", prefix: "" },
] as const;
export const LEAVE_TYPES = ["Medical Leave", "Casual Leave", "Annual Leave", "Short Leave", "Non-approved Leave"] as const;
export const HR_ROLES = ["Intern", "Trainee", "Junior", "Associate", "Senior", "Manager", "Custom Role"] as const;
export const ACTIVITY_CATEGORIES = ["Sports Event", "Team Meeting", "Office Celebration", "Company Function"] as const;
export const EMPLOYMENT_STATUSES = ["Active", "Resigned", "Terminated"] as const;
/** How the person works. Freelance and part-time people use the same screens as everyone else; only the Super Admin sees this. */
export const WORK_TYPES = ["Full-time", "Part-time", "Freelance"] as const;
export const ACTIVITY_STATUSES = ["Scheduled", "Completed"] as const;
