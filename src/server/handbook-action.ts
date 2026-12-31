"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail } from "@/lib/form";
import { HANDBOOK_PACKAGES, packageKey } from "@/lib/handbook-packages";
import { linesToRich, richToHtml } from "@/lib/rich-text";
import { Package } from "@/models/package";
import type { ActionState } from "@/types";

/** Adds the ticked packages of the Sales Team Handbook. One that is already in the list is never added twice or changed. */
export async function addHandbookPackagesAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("packages.manage");
  const ticked = new Set(formData.getAll("pick").map(String));
  if (!ticked.size) return fail("Tick at least one package.");
  await connectDb();
  const have = new Set((await Package.find().select("name").lean()).map((p) => packageKey(p.name)));
  const chosen = HANDBOOK_PACKAGES.filter((p) => ticked.has(p.name) && !have.has(packageKey(p.name)));
  if (!chosen.length) return fail("These packages are already in the list.");
  const now = Date.now();
  await Package.insertMany(chosen.map((p, i) => ({
    name: p.name, category: p.category, price: p.price, duration: p.duration, icon: p.icon ?? "", cover: "", status: "active", summary: "",
    description: richToHtml(p.from ? `${p.about}\nStarting price. The final price depends on the agreed scope.` : p.about),
    included: linesToRich(p.scope), features: p.scope,
    // The list shows the newest first, so package 01 is saved as the newest and the order matches the handbook.
    createdAt: new Date(now - i * 1000),
  })));
  await writeAudit(user.username, "package.handbook", { count: chosen.length });
  revalidatePath("/packages");
  return done(`${chosen.length} package${chosen.length === 1 ? "" : "s"} added.`);
}
