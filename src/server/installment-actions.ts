"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { clientBook } from "@/lib/finance-book";
import { done, fail } from "@/lib/form";
import { readPlan } from "@/lib/installments";
import { cents } from "@/lib/money";
import { Client } from "@/models/client";
import type { ActionState } from "@/types";

/** Saves a client's installment plan. The parts must add up to the price, so the plan and the balance never disagree. */
export async function saveInstallmentsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const code = String(formData.get("clientCode") ?? "");
  await connectDb();
  const client = await Client.findOne({ code }).select("name").lean();
  if (!client) return fail("Client not found.");
  const price = (await clientBook(todayISO(), code)).filter((r) => r.status !== "cancelled").reduce((s, r) => s + cents(r.price), 0);
  if (price <= 0) return fail("This client has no price yet. Add it under Finance, Clients.");
  const read = readPlan(formData, price);
  if (!("plan" in read)) return { ok: false, ...read };

  await Client.updateOne({ code }, { installments: read.plan });
  await writeAudit(admin.username, "client.installments", { code, count: read.plan.length });
  for (const path of ["/projects", "/finance", "/finance/clients", "/finance/installments"]) revalidatePath(path);
  return done("Installments saved.");
}
