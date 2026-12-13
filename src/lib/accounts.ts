import "server-only";
import { hashPassword } from "@/lib/auth";
import { seal } from "@/lib/secrets";
import { usernameFor, type Role } from "@/lib/permissions";
import { User } from "@/models/user";

/** The kinds of login that can be created. "hr" is an employee account whose username starts with HR_. */
export type LoginKind = Exclude<Role, "superadmin"> | "hr";

async function nextUsername(kind: LoginKind) {
  const prefix = kind === "hr" ? "HR_" : usernameFor(kind, 0).slice(0, -3);
  const rows = await User.find(kind === "hr" ? { username: { $regex: "^HR_" } } : { role: kind }).select("username").lean();
  const highest = rows.reduce((max, row) => Math.max(max, Number(row.username.replace(prefix, "")) || 0), 0);
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

/** The stored form of a new password: a hash to sign in with and an encrypted copy the Super Admin can view. */
export async function passwordFields(password: string) {
  return { passwordHash: await hashPassword(password), passwordVault: seal(password), passwordUpdatedAt: new Date() };
}

/** Creates a login with a temporary password the person must change at first sign-in. */
export async function createLogin(kind: LoginKind, fullName: string, password: string, extra: { email?: string; phone?: string } = {}) {
  const username = await nextUsername(kind);
  await User.create({ username, role: kind === "hr" ? "employee" : kind, fullName, ...extra, ...(await passwordFields(password)), mustChangePassword: true });
  return username;
}
