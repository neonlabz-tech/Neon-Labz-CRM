"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { CONTENT_COLUMNS, toIsoDay } from "@/lib/bulk-content";
import { done, fail } from "@/lib/form";
import { POST_STATUS, POST_TYPES } from "@/lib/marketing";
import { escapeRegex } from "@/lib/pagination";
import { deleteFromR2 } from "@/lib/r2";
import { readXlsx } from "@/lib/xlsx-read";
import { Client } from "@/models/client";
import { MarketingPlan } from "@/models/marketing-plan";
import type { ActionState } from "@/types";

const MAX_ROWS = 300;
type Post = { date: string; time: string; topic: string; type: (typeof POST_TYPES)[number]; status: (typeof POST_STATUS)[number] };

/** Excel and Word like to turn "-" into a long dash and add invisible spaces; both are put back so NCLI-002 is found. */
const cleanText = (v: string) => v.replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u00a0\u200b-\u200d\ufeff]/g, " ").replace(/\s+/g, " ").trim();
const monthLabel = (iso: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
const monthEnd = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Checks the whole file, then adds the posts. If any row is wrong nothing is added, and the rows to fix are listed. */
export async function importContentPlansAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("marketing.manage");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose the filled template (a .csv or .xlsx file).");
  if (file.size > 400_000) return fail("The file is too large. Split it into smaller files.");

  let table: string[][];
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    table = bytes.subarray(0, 2).toString("latin1") === "PK" ? readXlsx(bytes) : parseCsv(bytes.toString("utf8"));
  } catch {
    return fail("This file could not be read. Use the template, saved as Excel (.xlsx) or CSV.");
  }
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const missing = CONTENT_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) return fail(`This is not the template. Missing columns: ${missing.join(", ")}. Download the template again.`);
  const col = (row: string[], name: (typeof CONTENT_COLUMNS)[number]) => (row[header.indexOf(name)] ?? "").trim();
  const filled = table.slice(1).map((cells, i) => ({ cells, line: i + 2 })).filter((r) => r.cells.some((c) => c.trim()));
  const rows = filled.filter((r) => !col(r.cells, "plan_title").toLowerCase().startsWith("example plan"));
  if (!rows.length) return fail(filled.length ? "Only the two example rows were found. Delete them and add your own posts, one row each." : "The file has no rows. Fill the template and try again.");
  if (rows.length > MAX_ROWS) return fail(`Add at most ${MAX_ROWS} rows at a time.`);

  await connectDb();
  const errors: string[] = [];
  const bad = (line: number, text: string) => errors.push(`Row ${line}: ${text}`);
  const clients = new Map<string, string>();
  const found = new Map<string, string>();
  const plans = new Map<string, { clientCode: string; title: string; posts: Post[] }>();
  for (const { cells, line } of rows) {
    const clientText = cleanText(col(cells, "client_code"));
    const title = col(cells, "plan_title");
    const date = toIsoDay(col(cells, "date"));
    const topic = col(cells, "topic");
    const typeText = col(cells, "type").toLowerCase();
    const statusText = col(cells, "status").toLowerCase();
    const type = POST_TYPES.find((t) => t.toLowerCase() === (typeText || "poster"));
    const status = POST_STATUS.find((s) => s.toLowerCase() === (statusText || "pending"));
    if (!clientText) { bad(line, "client_code is empty."); continue; }
    if (!title) { bad(line, "plan_title is empty."); continue; }
    if (title.length > 160) { bad(line, "plan_title is too long."); continue; }
    if (!date) { bad(line, "date must look like 2030-01-31."); continue; }
    if (!topic) { bad(line, "topic is empty."); continue; }
    if (topic.length > 300) { bad(line, "topic is too long."); continue; }
    if (!type) { bad(line, `type must be ${POST_TYPES.join(" or ")}.`); continue; }
    if (!status) { bad(line, `status must be ${POST_STATUS.join(" or ")}.`); continue; }
    // The client is found by its code (NCLI-006) or by its exact name, as written in Client info.
    let clientCode = found.get(clientText.toLowerCase()) ?? "";
    if (!clientCode) {
      const client = await Client.findOne({ $or: [{ code: clientText.toUpperCase() }, { name: new RegExp(`^${escapeRegex(clientText)}$`, "i") }] }).select("code name").lean();
      if (client) { clientCode = client.code; clients.set(client.code, client.name); found.set(clientText.toLowerCase(), client.code); }
    }
    if (!clientCode) { bad(line, `no client with the code or name “${clientText}”. Use the client code from Client info (it looks like CLI001) or the exact client name.`); continue; }
    const key = `${clientCode}|${title.toLowerCase()}`;
    const plan = plans.get(key) ?? { clientCode, title, posts: [] };
    plan.posts.push({ date, time: col(cells, "time").slice(0, 20), topic, type, status });
    plans.set(key, plan);
  }
  if (errors.length) {
    // Show a few real client codes, so the person can see what the column should look like.
    const sample = await Client.find({}).select("code name").sort({ createdAt: -1 }).limit(4).lean();
    const hint = errors.some((e) => e.includes("no client")) && sample.length ? ` Your clients look like: ${sample.map((c) => `${c.code} (${c.name})`).join(", ")}.` : "";
    const shown = errors.slice(0, 6).join("  ·  ");
    return fail(`Nothing was added. Fix ${errors.length} row${errors.length === 1 ? "" : "s"} and upload again. ${shown}${errors.length > 6 ? `  ·  and ${errors.length - 6} more.` : ""}${hint}`);
  }

  let created = 0;
  let updated = 0;
  let added = 0;
  for (const plan of plans.values()) {
    const sorted = [...plan.posts].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    const existing = await MarketingPlan.findOne({ clientCode: plan.clientCode, title: new RegExp(`^${escapeRegex(plan.title)}$`, "i") });
    const months = existing ? existing.months.map((m) => ({ label: m.label ?? "", startDate: m.startDate ?? "", endDate: m.endDate ?? "", theme: m.theme ?? "", posts: m.posts.map((p) => ({ date: p.date ?? "", time: p.time ?? "", topic: p.topic ?? "", type: p.type, status: p.status })), ad: m.ad })) : [];
    for (const post of sorted) {
      const label = monthLabel(post.date);
      let month = months.find((m) => m.label === label);
      if (!month) {
        month = { label, startDate: monthStart(post.date), endDate: monthEnd(post.date), theme: "", posts: [], ad: {} as never };
        months.push(month);
      }
      // The same post twice (same day and topic) is not added again.
      if (month.posts.some((p) => p.date === post.date && p.topic.toLowerCase() === post.topic.toLowerCase())) continue;
      month.posts.push(post);
      added += 1;
    }
    // A new plan is put in date order. An existing plan is only added to at the end: the Content Tracker finds each post by its place
    // (month number and post number), so moving the posts already there would attach their Content IDs, captions and assignees to the wrong posts.
    if (!existing) {
      months.sort((a, b) => a.startDate.localeCompare(b.startDate));
      for (const m of months) m.posts.sort((a, b) => a.date.localeCompare(b.date));
    }
    const dates = months.flatMap((m) => m.posts.map((p) => p.date)).filter(Boolean).sort();
    const startDate = [existing?.startDate, dates[0]].filter(Boolean).sort()[0] ?? "";
    const endDate = [existing?.endDate, dates[dates.length - 1]].filter(Boolean).sort().reverse()[0] ?? "";
    if (existing) {
      const oldPdf = existing.pdfUrl;
      existing.set({ months, startDate, endDate, pdfUrl: "" });
      await existing.save();
      if (oldPdf) await deleteFromR2(oldPdf);
      updated += 1;
    } else {
      await MarketingPlan.create({ clientCode: plan.clientCode, clientName: clients.get(plan.clientCode) ?? "", title: plan.title, startDate, endDate, months, createdBy: user.username });
      created += 1;
    }
  }
  await writeAudit(user.username, "marketing.plan.imported", { plans: created + updated, posts: added });
  revalidatePath("/marketing/plans");
  return done(`Added ${added} post${added === 1 ? "" : "s"}: ${created} new plan${created === 1 ? "" : "s"}, ${updated} existing plan${updated === 1 ? "" : "s"} updated.`);
}
