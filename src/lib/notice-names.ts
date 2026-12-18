import { connectDb } from "@/lib/db";
import { Employee } from "@/models/hrms";
import { User } from "@/models/user";

const LOGIN = /\b[A-Z]{2,4}_\d{3}\b/g;

/** Notifications are stored with logins ("MD_001 marked..."). Show the person's name instead, for old and new ones alike. */
export async function withNames<T extends { text: string }>(items: T[]): Promise<T[]> {
  const logins = [...new Set(items.flatMap((i) => i.text.match(LOGIN) ?? []))];
  if (!logins.length) return items;
  await connectDb();
  const [rows, staff] = await Promise.all([
    User.find({ username: { $in: logins } }).select("username fullName").lean(),
    Employee.find({ username: { $in: logins } }).select("username name").lean(),
  ]);
  // The login's own full name first, then the name on the HR record.
  const names = new Map<string, string>(staff.filter((r) => r.name).map((r) => [r.username, r.name]));
  for (const r of rows) if (r.fullName) names.set(r.username, r.fullName);
  if (!names.size) return items;
  return items.map((i) => ({ ...i, text: i.text.replace(LOGIN, (u) => names.get(u) ?? u) }));
}
