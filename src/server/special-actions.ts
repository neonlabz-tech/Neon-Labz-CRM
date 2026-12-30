"use server";

import { isValidObjectId } from "mongoose";
import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { clientCode, nextSeq } from "@/lib/counters";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { quoteFigures } from "@/lib/money";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { otherUsernames, teamLeadUsernames } from "@/lib/project-access";
import { cleanRich, richHasText } from "@/lib/rich-text";
import { infoSchema } from "@/schemas/marketing";
import { specialClientSchema, specialProposalSchema, specialQuoteSchema, specialSrsSchema } from "@/schemas/special";
import { SOCIALS } from "@/lib/marketing";
import { seal } from "@/lib/secrets";
import { Client } from "@/models/client";
import { Lead } from "@/models/lead";
import { ManualSale, UNASSIGNED } from "@/models/manual-sale";
import { Payment } from "@/models/payment";
import { Project } from "@/models/project";
import { SPECIAL_TYPES, SpecialClient, SpecialDoc, type SpecialKind } from "@/models/special";
import type { ActionState } from "@/types";

const PREFIX: Record<SpecialKind, string> = { quotation: "SC-Q", proposal: "SC-P", srs: "SC-SRS" };

function refresh() {
  revalidatePath("/special-clients", "layout");
  revalidatePath("/dashboard");
}

async function numberFor(kind: SpecialKind) {
  return `${PREFIX[kind]}-${String(await nextSeq(`special-${kind}`)).padStart(4, "0")}`;
}

/* ---------- Clients ---------- */

export async function saveSpecialClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const parsed = specialClientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = parsed.data;
  await connectDb();
  if (id) {
    if (!isValidObjectId(id)) return fail("That client was not found.");
    const result = await SpecialClient.updateOne({ _id: id }, data);
    if (!result.matchedCount) return fail("That client was not found.");
    // Documents keep the client's name as it was written, so a rename is copied to them.
    await SpecialDoc.updateMany({ clientId: id }, { clientName: data.name });
    // The Clients record made when it was sent to the PM / MD follows the same details.
    const mirror = await Client.findOne({ specialId: id }).select("code").lean();
    if (mirror) {
      await Client.updateOne({ code: mirror.code }, { name: data.name, email: data.email, phone: data.phone, address: data.address, contactName: data.contact });
      await Project.updateMany({ clientCode: mirror.code }, { clientName: data.name });
    }
    await writeAudit(user.username, "special.client.updated", { id, name: data.name });
    refresh();
    return done("Client saved.");
  }
  const code = `SC-${String(await nextSeq("special-client")).padStart(3, "0")}`;
  await SpecialClient.create({ ...data, code });
  await writeAudit(user.username, "special.client.created", { code, name: data.name });
  refresh();
  return done(`${data.name} added as ${code}.`);
}

export async function deleteSpecialClientAction(id: string): Promise<ActionState> {
  const user = await requireAction("special.manage");
  if (!isValidObjectId(id)) return fail("That client was not found.");
  await connectDb();
  const client = await SpecialClient.findByIdAndDelete(id).select("name code clientCode").lean();
  if (!client) return fail("That client was not found.");
  // The Clients record made for the PM / MD goes too. When a project already started it stays with the project, marked Cancelled.
  const mirror = client.clientCode ? await Client.findOne({ code: client.clientCode, specialId: id }).select("code").lean() : null;
  const started = mirror ? Boolean(await Project.exists({ clientCode: mirror.code })) : false;
  if (mirror && started) await Client.updateOne({ code: mirror.code }, { stage: "cancelled" });
  else if (mirror) {
    await Client.deleteOne({ code: mirror.code });
    // One that came from a lead is not added again from it.
    await Lead.updateOne({ clientCode: mirror.code }, { clientRemoved: true });
  }
  const docs = await SpecialDoc.deleteMany({ clientId: id });
  await writeAudit(user.username, "special.client.deleted", { code: client.code, name: client.name, documents: docs.deletedCount });
  refresh();
  revalidatePath("/clients");
  const kept = started ? " Its project is kept, and it shows as Cancelled in All clients." : "";
  return done(`${docs.deletedCount ? `${client.name} and ${docs.deletedCount} document${docs.deletedCount === 1 ? "" : "s"} deleted.` : `${client.name} deleted.`}${kept}`);
}

/**
 * "Make special": a normal client whose work is free. It joins the special clients with the same code, project and team, and leaves Finance.
 * A client who paid stays normal, so income never loses its client. "Move to Clients" is the way back.
 */
export async function makeSpecialClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("payments.approve");
  const code = String(formData.get("code") ?? "");
  const type = SPECIAL_TYPES.find((t) => t === formData.get("type"));
  if (!type) return { ok: false, message: "Choose a type.", errors: { type: "Choose a type." } };
  await connectDb();
  const client = await Client.findOne({ code }).lean();
  if (!client) return fail("Client not found.");
  if (client.specialId) return fail(`${client.name} is already a special client.`);
  if (client.guest) return fail(`${client.name} is a guest entry, so it can't be made special.`);
  if ((await ManualSale.exists({ clientCode: code, $or: [{ collected: { $gt: 0 } }, { "payments.0": { $exists: true } }] })) || (await Payment.exists({ clientCode: code, status: "confirmed" }))) {
    return fail(`${client.name} has paid, so they stay a normal client. If the payment was a mistake, remove it in Finance, Clients first.`);
  }
  if (await Payment.exists({ clientCode: code, status: "pending" })) return fail(`${client.name} has a payment waiting for approval. Reject it under Approvals first.`);

  const details = { name: client.name, type, contact: client.contactName, phone: client.phone, email: client.email, address: client.address, moved: false, clientCode: code };
  const sentTo = client.held ? [] : client.workType === "both" ? ["pm", "marketing"] : [client.workType === "marketing" ? "marketing" : "pm"];
  // One that was special before comes back to its old record, with its documents.
  let special = await SpecialClient.findOneAndUpdate({ clientCode: code, moved: true }, { ...details, sentTo }, { returnDocument: "after" }).lean();
  if (!special) {
    special = (await SpecialClient.create({ ...details, sentTo, code: `SC-${String(await nextSeq("special-client")).padStart(3, "0")}` })).toObject();
  }
  await ManualSale.deleteMany({ clientCode: code, collected: 0 });
  await Client.updateOne({ code }, { specialId: String(special._id), service: `Special client · ${type}`, installments: [], ...(client.stage === "cancelled" ? { stage: "expected", early: true } : {}) });
  await writeAudit(user.username, "special.client.made", { code: special.code, client: code, name: client.name });
  refresh();
  for (const path of ["/clients", "/finance", "/finance/clients", "/finance/installments"]) revalidatePath(path);
  return done(`${client.name} is now a special client (free).`);
}

/**
 * Take a special client back from one of the people it was sent to (PM, MD, the team lead or the Other team), so who has it can be changed.
 * Nobody is notified. The Clients record the PM and MD work from stays; only its work type follows who is left.
 */
export async function unsendSpecialClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const id = String(formData.get("id") ?? "");
  const target = String(formData.get("target") ?? "");
  if (!isValidObjectId(id)) return fail("That client was not found.");
  if (!["pm", "marketing", "lead", "other"].includes(target) && !/^fl:[A-Z]{2,3}_\d{3}$/.test(target)) return fail("Choose who to take it back from.");
  await connectDb();
  const client = await SpecialClient.findById(id).lean();
  if (!client) return fail("That client was not found.");
  const sentTo = (client.sentTo ?? []).filter((r) => r !== target);
  await SpecialClient.updateOne({ _id: id }, { sentTo });
  const parts = sentTo.filter((r) => r === "pm" || r === "marketing");
  if ((target === "pm" || target === "marketing") && client.clientCode && parts.length) {
    await Client.updateOne({ code: client.clientCode }, { workType: parts.length > 1 ? "both" : parts[0] === "marketing" ? "marketing" : "software" });
  }
  await writeAudit(user.username, "special.client.unsent", { code: client.code, name: client.name, from: target });
  refresh();
  revalidatePath("/clients");
  const label = target === "pm" ? "the PM" : target === "marketing" ? "the MD" : target === "lead" ? "the team lead" : target.startsWith("fl:") ? target.slice(3) : "the Other team";
  return done(`${client.name} taken back from ${label}.`);
}

/**
 * The Super Admin sends a special client to the PM, the MD or both. They are notified, and a Clients record is made
 * so they can start the project and its milestones through the normal flow.
 * It can also go to the team lead or to the Other team (freelancers): they are only notified and shown under "Sent to";
 * the PM or the Super Admin still starts the project and adds them to its team.
 */
export async function sendSpecialClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const id = String(formData.get("id") ?? "");
  const target = String(formData.get("target") ?? "");
  if (!isValidObjectId(id)) return fail("That client was not found.");
  if (!["pm", "marketing", "both", "lead", "other", "freelancers"].includes(target)) return fail("Choose who to send it to.");
  await connectDb();
  const client = await SpecialClient.findById(id).lean();
  if (!client) return fail("That client was not found.");

  const roles: ("pm" | "marketing")[] = target === "both" ? ["pm", "marketing"] : target === "pm" || target === "marketing" ? [target] : [];
  // "freelancers": only the freelancers ticked (they must be in an Other department); stored as "fl:EMP_008".
  const freelancers = new Set(await otherUsernames());
  const picked = target === "freelancers" ? [...new Set(formData.getAll("people").map(String))].filter((u) => freelancers.has(u)) : [];
  if (target === "freelancers" && !picked.length) return fail("Tick at least one freelancer.");
  const extra = target === "lead" || target === "other" ? [target] : picked.map((u) => `fl:${u}`);
  const sentTo = [...new Set([...(client.sentTo ?? []), ...roles, ...extra])];
  const parts = sentTo.filter((r) => r === "pm" || r === "marketing");
  const workType = parts.length > 1 ? "both" : parts[0] === "marketing" ? "marketing" : "software";

  let code = client.clientCode ?? "";
  // Only the PM and the MD get a Clients record to start the project from; the team lead and the Other team are just told.
  if (roles.length) {
    if (code && (await Client.exists({ code }))) {
      await Client.updateOne({ code }, { workType });
    } else {
      code = clientCode(await nextSeq("client"));
      await Client.create({
        code, name: client.name, email: client.email, phone: client.phone, address: client.address, contactName: client.contact,
        service: `Special client · ${client.type}`, workType, leadId: client.code, salesOwner: UNASSIGNED, specialId: id,
      });
    }
  }
  await SpecialClient.updateOne({ _id: id }, { sentTo, sentAt: new Date(), ...(code ? { clientCode: code } : {}) });

  const text = `${user.username} sent you ${client.name} (${client.code}). Open Clients to start the project and add its milestones.`;
  for (const role of roles) await notifyRole(role, text, "/clients");
  const heads = `${user.username} sent ${client.name} (${client.code}) to your team. You will be added to its project team when the project starts.`;
  if (target === "lead") await notifyUsers(await teamLeadUsernames(), heads, "/notifications");
  if (target === "other") await notifyUsers([...freelancers], heads, "/notifications");
  if (target === "freelancers") await notifyUsers(picked, heads, "/notifications");
  await writeAudit(user.username, "special.client.sent", { code: client.code, name: client.name, to: [...roles, ...extra].join(",") });
  refresh();
  revalidatePath("/clients");
  const label = (r: string) => (r === "pm" ? "PM" : r === "marketing" ? "MD" : r === "lead" ? "the team lead" : r.startsWith("fl:") ? r.slice(3) : "the Other team");
  return done(`${client.name} sent to ${[...roles, ...extra].map(label).join(" and ")}.`);
}

/* ---------- Client info ---------- */

/** The same form as the marketing client info. Its "client code" holds the special client's id. */
export async function saveSpecialInfoAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const parsed = infoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { clientCode: clientId, ...fields } = parsed.data;
  if (!isValidObjectId(clientId)) return fail("Choose a client.");
  await connectDb();
  const client = await SpecialClient.findById(clientId).select("info").lean();
  if (!client) return fail("That client was not found.");
  const old = ((client.info ?? {}) as { social?: Record<string, { password?: string }> }).social ?? {};
  const social: Record<string, { username: string; password: string; pageLink: string }> = {};
  for (const key of SOCIALS) {
    const typed = String(formData.get(`social_${key}_password`) ?? "").trim();
    social[key] = {
      username: String(formData.get(`social_${key}_username`) ?? "").trim().slice(0, 200),
      pageLink: String(formData.get(`social_${key}_pageLink`) ?? "").trim().slice(0, 300),
      password: typed ? seal(typed) : old[key]?.password ?? "",
    };
  }
  await SpecialClient.updateOne({ _id: clientId }, { info: { ...fields, social }, infoSaved: true });
  await writeAudit(user.username, "special.info.saved", { clientId });
  refresh();
  return done("Client info saved.");
}

export async function clearSpecialInfoAction(id: string): Promise<ActionState> {
  const user = await requireAction("special.manage");
  if (!isValidObjectId(id)) return fail("That client was not found.");
  await connectDb();
  const result = await SpecialClient.updateOne({ _id: id }, { info: {}, infoSaved: false });
  if (!result.matchedCount) return fail("That client was not found.");
  await writeAudit(user.username, "special.info.cleared", { id });
  refresh();
  return done("Client info removed.");
}

/* ---------- Quotations ---------- */

export async function saveSpecialQuoteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const parsed = specialQuoteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, clientId, lines, discount, terms, ...rest } = parsed.data;
  if (!isValidObjectId(clientId)) return fail("Choose a client.");
  await connectDb();
  const client = await SpecialClient.findById(clientId).select("name").lean();
  if (!client) return fail("That client was not found.");
  const figures = quoteFigures(lines.reduce((sum, line) => sum + line.price, 0), discount);
  const data = {
    ...rest,
    clientId,
    clientName: client.name,
    items: lines.map((line) => ({ name: line.name, price: line.price, scope: richHasText(line.scope) ? cleanRich(line.scope) : "" })),
    subtotal: figures.subtotal,
    discountPercent: figures.discountPercent,
    discount: figures.discount,
    total: figures.total,
    body: richHasText(terms) ? cleanRich(terms) : "As agreed with the client.",
  };
  if (id) {
    if (!isValidObjectId(id)) return fail("That quotation was not found.");
    const result = await SpecialDoc.updateOne({ _id: id, kind: "quotation" }, data);
    if (!result.matchedCount) return fail("That quotation was not found.");
    await writeAudit(user.username, "special.quotation.updated", { id });
    refresh();
    return done("Quotation saved.");
  }
  const number = await numberFor("quotation");
  await SpecialDoc.create({ ...data, kind: "quotation", number });
  await writeAudit(user.username, "special.quotation.created", { number, client: client.name });
  refresh();
  return done(`Quotation ${number} created.`);
}

/* ---------- Proposals and SRS documents ---------- */

/** Both use the project-report forms; their fields are kept together in `data` and the PDF is made from them. */
async function saveStructured(kind: "proposal" | "srs", input: Record<string, unknown>): Promise<ActionState> {
  const user = await requireAction("special.manage");
  const { id, clientId, title, date, ...data } = input as { id?: string; clientId: string; title: string; date: string } & Record<string, unknown>;
  if (!isValidObjectId(clientId)) return fail("Choose a client.");
  await connectDb();
  const client = await SpecialClient.findById(clientId).select("name").lean();
  if (!client) return fail("That client was not found.");
  const row = { title, date: date || new Date().toISOString().slice(0, 10), clientId, clientName: client.name, data };
  if (id) {
    if (!isValidObjectId(id)) return fail("That document was not found.");
    const result = await SpecialDoc.updateOne({ _id: id, kind }, row);
    if (!result.matchedCount) return fail("That document was not found.");
    await writeAudit(user.username, `special.${kind}.updated`, { id });
    refresh();
    return done("Document saved.");
  }
  const number = await numberFor(kind);
  await SpecialDoc.create({ ...row, kind, number });
  await writeAudit(user.username, `special.${kind}.created`, { number, client: client.name });
  refresh();
  return done(`${number} created.`);
}

export async function saveSpecialProposalAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAction("special.manage");
  const parsed = specialProposalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  return saveStructured("proposal", parsed.data);
}

export async function saveSpecialSrsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAction("special.manage");
  const parsed = specialSrsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  return saveStructured("srs", parsed.data);
}

export async function deleteSpecialDocAction(id: string): Promise<ActionState> {
  const user = await requireAction("special.manage");
  if (!isValidObjectId(id)) return fail("That document was not found.");
  await connectDb();
  const doc = await SpecialDoc.findByIdAndDelete(id).select("number kind").lean();
  if (!doc) return fail("That document was not found.");
  await writeAudit(user.username, `special.${doc.kind}.deleted`, { number: doc.number });
  refresh();
  return done(`${doc.number} deleted.`);
}
