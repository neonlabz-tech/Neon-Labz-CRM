import "server-only";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { ownLeads } from "@/lib/own";
import { Lead } from "@/models/lead";
import { Notice } from "@/models/notice";

const OPEN = { $nin: ["Converted", "Lost"] as const };
/** Checked at most this often per person, so opening page after page does not query the leads every time. */
const EVERY_MS = 30 * 60 * 1000;
const lastChecked = new Map<string, number>();

/**
 * Once a day (the first time the salesperson opens the CRM that day), puts "N follow-ups today" in their notifications,
 * so the list reaches them even if they never open the dashboard. Never throws: a failure here must not stop the page.
 */
export async function followUpNotice(username: string, role: "sales" | "superadmin" = "sales"): Promise<void> {
  const last = lastChecked.get(username) ?? 0;
  if (Date.now() - last < EVERY_MS) return;
  lastChecked.set(username, Date.now());
  try {
    await connectDb();
    const today = todayISO();
    // A salesperson follows up their own leads. The Super Admin follows up the leads of Own projects (the ones the Super Admin added).
    const mine = role === "superadmin" ? ownLeads(username) : { owner: username };
    const link = role === "superadmin" ? "/leads?own=1&fu=" : "/leads?fu=";
    const [dueToday, overdue] = await Promise.all([
      Lead.countDocuments({ ...mine, status: OPEN, next: today }),
      Lead.countDocuments({ ...mine, status: OPEN, next: { $gt: "", $lt: today } }),
    ]);
    if (!dueToday && !overdue) return;
    const since = new Date(`${today}T00:00:00+05:30`);
    if (await Notice.exists({ to: username, link: { $in: [`${link}today`, `${link}overdue`] }, createdAt: { $gte: since } })) return;
    const parts = [`${dueToday} follow-up${dueToday === 1 ? "" : "s"} due today`, overdue ? `${overdue} overdue` : ""].filter(Boolean);
    await Notice.create({ to: username, text: `${parts.join(", ")}. Open Leads to see the list.`, link: `${link}${overdue && !dueToday ? "overdue" : "today"}` });
  } catch {
    // Not important enough to break the page.
  }
}
