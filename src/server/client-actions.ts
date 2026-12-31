"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { deleteFromR2 } from "@/lib/r2";
import { notifyRole } from "@/lib/notify";
import { uploadFile } from "@/lib/uploads";
import { clientContactsSchema } from "@/schemas/client";
import { Client } from "@/models/client";
import { Invoice } from "@/models/invoice";
import { Lead } from "@/models/lead";
import { ManualSale } from "@/models/manual-sale";
import { Payment } from "@/models/payment";
import { Project } from "@/models/project";
import { SpecialClient } from "@/models/special";
import type { ActionState } from "@/types";

export async function saveClientLogoAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("clients.view");
  const code = String(formData.get("code") ?? "");
  await connectDb();
  const client = await Client.findOne({ code }).select("logo").lean();
  if (!client) return fail("Client not found.");

  const remove = formData.get("removeLogo") === "on";
  const upload = await uploadFile(formData.get("logo"), "logos", { images: true, maxMb: 2, what: "logo" });
  if (upload.error) return fail(upload.error);
  if (!upload.url && !remove) return fail("Choose a logo to upload.");

  const logo = upload.url || "";
  await Client.updateOne({ code }, { logo });
  if (client.logo) await deleteFromR2(client.logo);
  await writeAudit(user.username, "client.logo", { code });
  revalidatePath("/clients");
  return done(logo ? "Logo saved." : "Logo removed.");
}

/** The main person, an assigned person, contact details and any sub contacts of a paying client. */
export async function saveClientContactsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("clients.view");
  const { logo: file, removeLogo, ...fields } = Object.fromEntries(formData);
  const parsed = clientContactsSchema.safeParse(fields);
  if (!parsed.success) return invalid(parsed.error);
  const { code, email, phone, workType, ...rest } = parsed.data;
  await connectDb();
  const existing = await Client.findOne({ code }).select("logo").lean();
  if (!existing) return fail("Client not found.");
  // A new file replaces the old logo; the box removes it; otherwise the logo stays as it is.
  const upload = await uploadFile(file ?? null, "logos", { images: true, maxMb: 2, what: "logo" });
  if (upload.error) return fail(upload.error);
  const logoChange = upload.url ? { logo: upload.url } : removeLogo === "on" ? { logo: "" } : {};
  // Only the Super Admin and the Project Manager may change which work a client has, since that decides who sees the client.
  const canSetWork = user.role === "superadmin" || user.role === "pm";
  const result = await Client.updateOne({ code }, { ...rest, ...logoChange, email, phone, ...(canSetWork && workType ? { workType } : {}) });
  if (!result.matchedCount) return fail("Client not found.");
  if ("logo" in logoChange && existing.logo) await deleteFromR2(existing.logo);
  // The same name everywhere: projects, Finance and the special clients list.
  await Promise.all([
    Project.updateMany({ clientCode: code }, { clientName: rest.name }),
    ManualSale.updateMany({ clientCode: code }, { business: rest.name }),
    SpecialClient.updateMany({ clientCode: code }, { name: rest.name }),
  ]);
  await writeAudit(user.username, "client.update", { code });
  for (const path of ["/clients", "/projects", "/finance/clients", "/special-clients"]) revalidatePath(path);
  return done("Client saved.");
}

/** The Super Admin chooses who works with a client: the PM, Marketing, both, or nobody yet. The team is notified and finds the client in Clients. */
export async function sendClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("payments.approve");
  const code = String(formData.get("code") ?? "");
  const target = String(formData.get("target") ?? "");
  if (!["software", "marketing", "both", "none"].includes(target)) return { ok: false, message: "Choose who gets the client.", errors: { target: "Choose who gets the client." } };
  await connectDb();
  const client = await Client.findOne({ code }).select("name stage workType held").lean();
  if (!client) return fail("Client not found.");
  if (client.stage === "cancelled" && target !== "none") return fail(`${client.name} was cancelled. Bring them back in Finance, Clients first.`);
  if (target === "none") {
    if (await Project.exists({ clientCode: code, archived: false })) return fail(`${client.name} already has a project, so the team keeps seeing them.`);
    await Client.updateOne({ code }, { held: true });
  } else {
    await Client.updateOne({ code }, { held: false, workType: target });
    // Only a team that did not have the client before is told.
    const had = (side: string) => !client.held && (client.workType === side || client.workType === "both");
    const text = `${client.name} is ready for you. Open Clients to start the work.`;
    if (target !== "marketing" && !had("software")) await notifyRole("pm", text, "/clients");
    if (target !== "software" && !had("marketing")) await notifyRole("marketing", text, "/clients");
  }
  await writeAudit(user.username, "client.sent", { code, target });
  revalidatePath("/clients");
  return done(target === "none" ? `Only you see ${client.name} now.` : `${client.name} sent to ${{ software: "the PM", marketing: "Marketing", both: "the PM and Marketing" }[target]}.`);
}

/**
 * The Super Admin removes a client. A client that already has a project or any payment, receipt or manual sale is kept,
 * because those records feed the projects, finance and reports; the message says which one is in the way.
 */
export async function deleteClientAction(code: string): Promise<ActionState> {
  const user = await requireAction("clients.delete");
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(code)) return fail("Client not found.");
  await connectDb();
  const client = await Client.findOne({ code }).select("code name leadId specialId").lean();
  if (!client) return fail("Client not found.");
  if (await Project.exists({ clientCode: code })) return fail(`${client.name} has a project, so the client cannot be removed.`);
  if ((await Payment.exists({ clientCode: code, status: { $ne: "cancelled" } })) || (await Invoice.exists({ clientCode: code }))) return fail(`${client.name} has payment or receipt records, so the client cannot be removed.`);
  if (await ManualSale.exists({ clientCode: code })) return fail(`${client.name} comes from a manual sale or guest entry. Remove it from there (Approvals, Manual sales; or Own projects, Leads, Guest tab).`);
  await Client.deleteOne({ code });
  // A lead stays Converted, but its client is not added again; a special client is no longer with the PM or MD.
  await Lead.updateOne({ clientCode: code }, { clientRemoved: true });
  if (client.specialId) {
    await SpecialClient.updateOne({ clientCode: code }, { clientCode: "", $pull: { sentTo: { $in: ["pm", "marketing"] } } });
    revalidatePath("/special-clients");
  }
  await writeAudit(user.username, "client.deleted", { code, name: client.name });
  revalidatePath("/clients");
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  return done(`${client.name} removed.`);
}
