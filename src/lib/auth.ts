import "server-only";
import { cache } from "react";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { connectDb } from "./db";
import { env } from "./env";
import { clockMinutes, isWeekend, WORK_END } from "./attendance";
import { todayISO } from "./dates";
import { writeAudit } from "./audit";
import { staffHoursOn } from "./access";
import { actionsForPages } from "./access-pages";
import { can, isHr, isTeamLead, type Action, type Role } from "./permissions";
import { AccessRole } from "@/models/access-role";
import { User } from "@/models/user";
import type { SessionUser } from "@/types";

// A new cookie name: sessions made before the daily sign-out was added (they lasted 7 days) are simply not used any more.
export const SESSION_COOKIE = "neon_sid";
/*
 * Staff (everyone except the Super Admin): sign-in is open on working days from OPENS to 5:30 PM, the session ends at 5:30 PM, and on
 * Saturday and Sunday they cannot sign in at all. The Super Admin has no limit: signs in at any time and stays signed in until they
 * sign out (or SUPERADMIN_DAYS pass). The 3:00 AM rule below is only for the cases that are left (it is the fallback end of a session).
 */
/** The limit above is a switch the Super Admin turns on and off on the dashboard (see lib/access.ts); it is on unless switched off. */
const SUPERADMIN_DAYS = 7;
const SESSION_END_HOUR = 3;
const SESSION_MIN_HOURS = 2;
const COLOMBO_OFFSET = 19_800_000;
/** Staff can sign in from this time on a weekday. */
export const OPENS = "08:00";
const toMin = (hhmm: string) => { const [h = 0, m = 0] = hhmm.split(":").map(Number); return h * 60 + m; };

/**
 * For a staff login: "weekend" all day Saturday and Sunday (company leave), then on working days "after" from 5:30 PM and "before" until 8:00 AM.
 * Otherwise "". The CRM is closed to them then. The Super Admin is never blocked.
 */
export function closedNow(role: Role, now = new Date(), limit = true): "" | "before" | "after" | "weekend" {
  if (!limit || role === "superadmin") return "";
  if (isWeekend(todayISO(now))) return "weekend";
  const minutes = clockMinutes(now);
  return minutes >= toMin(WORK_END) ? "after" : minutes < toMin(OPENS) ? "before" : "";
}

/** When a session that starts at `from` (milliseconds) ends. */
export function sessionEnd(from = Date.now(), role?: Role, limit = true): number {
  // The Super Admin is not signed out each day: the session lasts SUPERADMIN_DAYS unless they sign out themselves.
  if (role === "superadmin") return from + SUPERADMIN_DAYS * 86_400_000;
  const day = todayISO(new Date(from));
  if (limit && role && !isWeekend(day)) {
    const close = new Date(`${day}T${WORK_END}:00+05:30`).getTime();
    if (close > from) return close;
  }
  const local = from + COLOMBO_OFFSET;
  let end = Math.floor(local / 86_400_000) * 86_400_000 + SESSION_END_HOUR * 3_600_000;
  if (end - local < SESSION_MIN_HOURS * 3_600_000) end += 86_400_000;
  return end - COLOMBO_OFFSET;
}

const key = () => new TextEncoder().encode(env.jwtSecret());

export const hashPassword = (value: string) => bcrypt.hash(value, 10);
export const verifyPassword = (value: string, hash: string) => bcrypt.compare(value, hash);

/** Returns the session's own id and when it ends, so the Activity log can pair a sign-in with its sign-out. */
export async function createSession(username: string, role: Role): Promise<{ sid: string; expiresAt: Date }> {
  const sid = randomUUID();
  const end = sessionEnd(Date.now(), role, await staffHoursOn());
  const token = await new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(username)
    .setJti(sid)
    .setIssuedAt()
    .setExpirationTime(Math.floor(end / 1000))
    .sign(key());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.max(60, Math.floor((end - Date.now()) / 1000)),
  });
  return { sid, expiresAt: new Date(end) };
}

/** The id of the session in this browser, or "" when there is none (or it is an older one without an id). */
export async function currentSessionId(): Promise<string> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return "";
  try {
    return (await jwtVerify(token, key())).payload.jti ?? "";
  } catch {
    return "";
  }
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  let username = "";
  try {
    username = (await jwtVerify(token, key())).payload.sub ?? "";
  } catch {
    return null;
  }
  await connectDb();
  const user = await User.findOne({ username, active: true })
    .select("username role fullName email mustChangePassword teamLead leadDepartment accessRole")
    .lean();
  if (!user) return null;
  // A custom role given to an employee (People & logins) also opens the pages it was ticked for. It is read on every request, so a change shows at once.
  let extra: Action[] = [];
  let accessRoleName = "";
  if (user.role === "employee" && user.accessRole) {
    try {
      const custom = await AccessRole.findById(user.accessRole).select("name pages").lean();
      if (custom) {
        extra = actionsForPages(custom.pages);
        accessRoleName = custom.name;
      }
    } catch {
      // An id that no longer exists simply gives no extra pages.
    }
  }
  return {
    username: user.username,
    role: user.role,
    fullName: user.fullName ?? "",
    email: user.email ?? "",
    mustChangePassword: user.mustChangePassword,
    hr: user.role === "employee" && isHr(user.username),
    lead: user.role === "employee" && (isTeamLead(user.username) || Boolean(user.teamLead)),
    leadDepartment: user.leadDepartment === "marketing" ? "marketing" : "software",
    extra,
    accessRoleName,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  // "?s=0" tells the login page to clear a leftover cookie (for example, the account was switched off), so the two pages never bounce between each other.
  if (!user) redirect("/login?s=0");
  return user;
}

export async function requireAction(action: Action): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, action, user.hr, user.lead, user.extra)) {
    await writeAudit(user.username, "permission.denied", { action });
    notFound();
  }
  return user;
}

export async function ensureSeed() {
  await connectDb();
  if (await User.exists({ role: "superadmin" })) return;
  await User.create({
    username: "SA_001",
    role: "superadmin",
    passwordHash: await hashPassword(env.seedPassword()),
    mustChangePassword: true,
  });
  await writeAudit("system", "seed.superadmin", { username: "SA_001" });
}
