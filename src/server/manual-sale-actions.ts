"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { clientCode, nextSeq } from "@/lib/counters";
import { manualSaleCode } from "@/lib/counters-format";
import { done, fail, invalid } from "@/lib/form";
import { readPlan } from "@/lib/installments";
import { cents, formatMoney, round2 } from "@/lib/money";
import { addLeadClient } from "@/lib/lead-client";
import { notifyRole } from "@/lib/notify";
import { workTypeOf } from "@/lib/work-type";
import { escapeRegex } from "@/lib/pagination";
import { isId } from "@/lib/project-access";
import { expectedClientSchema, manualSaleSchema, moveSpecialSchema, salePaymentSchema } from "@/schemas/manual-sale";
import { Client } from "@/models/client";
import { Lead } from "@/models/lead";
import { MANUAL_SALE_STATUSES, ManualSale, UNASSIGNED } from "@/models/manual-sale";
import { Project } from "@/models/project";
import { Package } from "@/models/package";
import { Payment } from "@/models/payment";
import { Quotation } from "@/models/quotation";
import { SpecialClient } from "@/models/special";
import { User } from "@/models/user";
import type { ActionState } from "@/types";

function refresh() {
  for (const path of ["/approvals", "/sales-reports", "/sales-overview", "/dashboard", "/clients", "/finance", "/finance/clients", "/finance/installments", "/finance/revenue"]) revalidatePath(path);
}

/**
 * A confirmed sale makes its client a client and tells whoever will do the work.
 * With `stage` "expected" the client joins before paying, so the project can start; the first payment confirms them.
 * The client is found by name, so a second sale for the same client does not create a second record.
 */
async function joinPayingClients(sale: { _id: unknown; saleCode: string; business: string; service: string; owner: string; goesTo: string; guest?: boolean; leadId?: string; clientCode?: string }, adminName: string, stage: "expected" | "confirmed" = "confirmed") {
  const workType = sale.goesTo === "marketing" ? "marketing" : sale.goesTo === "both" ? "both" : sale.goesTo === "project" ? "software" : workTypeOf(sale.service);
  // A price set for a converted lead belongs to that lead's client, whatever it is called now.
  const known = await Client.findOne(sale.leadId && sale.clientCode ? { code: sale.clientCode } : { name: new RegExp(`^${escapeRegex(sale.business)}$`, "i") }).select("code workType leadId ownOnly stage held").lean();
  const wasExpected = known?.stage === "expected";
  let code = known?.code ?? "";
  if (!code) {
    code = clientCode(await nextSeq("client"));
    await Client.create({
      code, name: sale.business, service: sale.service, workType, leadId: sale.saleCode,
      // A sale the Super Admin keeps for themselves shows under "Own projects".
      salesOwner: sale.owner !== UNASSIGNED ? sale.owner : sale.goesTo === "own" ? adminName : UNASSIGNED,
      ownOnly: sale.goesTo === "own",
      guest: Boolean(sale.guest),
      stage, early: stage === "expected",
    });
  } else if (sale.goesTo === "own") {
    // Only a client this very sale made can be kept private; a client who already paid through the normal flow stays visible.
    if (known?.leadId === sale.saleCode) await Client.updateOne({ code }, { ownOnly: true });
  } else if (known?.ownOnly) {
    await Client.updateOne({ code }, { ownOnly: false });
  }
  if (known && stage === "confirmed" && known.stage && known.stage !== "confirmed") await Client.updateOne({ code }, { stage: "confirmed", approvedAt: new Date() });
  // A client who already paid for something else stays confirmed; only the client this sale made goes back to expected.
  if (known && stage === "expected" && (known.stage === "cancelled" || known.leadId === sale.saleCode)) await Client.updateOne({ code }, { stage: "expected", early: true });
  await ManualSale.updateOne({ _id: sale._id }, { clientCode: code });
  // A returning client who now buys the other kind of work becomes "both".
  if (known && known.workType !== workType && known.workType !== "both" && sale.goesTo !== "own") await Client.updateOne({ code }, { workType: known.workType && known.workType !== workType ? "both" : workType });
  const text = stage === "expected"
    ? `${sale.business} was added and has not paid yet. Open Clients to start the work.`
    : wasExpected ? `${sale.business} made the first payment.` : `${sale.business} is now a client. Open Clients to start the work.`;
  await notifyRole("superadmin", text, "/clients");
  // The teams hear about work, not payments: nothing when a client they already have pays, or while the client is held.
  if (known?.held || wasExpected) return;
  const work = `${sale.business} is ready for you. Open Clients to start the work.`;
  if (sale.goesTo === "project" || sale.goesTo === "both") await notifyRole("pm", work, "/clients");
  if (sale.goesTo === "marketing" || sale.goesTo === "both") await notifyRole("marketing", work, "/clients");
}

/** An expected client who does not go ahead (or whose sale goes back to pending) can start no new project. A client who paid is never touched. */
async function cancelExpectedClient(saleCode: string) {
  await Client.updateOne({ leadId: saleCode, stage: "expected" }, { stage: "cancelled" });
}

/**
 * Money already collected when a sale is confirmed becomes its first receipt, so a sale that was paid in full
 * (or in part) at the start gets its bill without a separate "Add payment".
 */
async function openingReceipt(id: unknown) {
  const sale = await ManualSale.findById(id).select("saleCode collected date payments").lean();
  if (!sale || (sale.payments ?? []).length > 0 || sale.collected <= 0) return;
  await ManualSale.updateOne({ _id: id, "payments.0": { $exists: false } }, { $push: { payments: { receiptNo: `${sale.saleCode}-R1`, amount: sale.collected, date: sale.date, method: "", transactionId: "" } } });
}

export async function saveManualSaleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const parsed = manualSaleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, guest: guestFlag, ...fields } = parsed.data;
  const guest = guestFlag === "1";
  await connectDb();
  // A guest's service is one or more package names picked from the list or typed. An id from an older form is turned into the package's name.
  const single = guest && isId(fields.service) ? await Package.findOne({ _id: fields.service, status: "active" }).select("name").lean() : null;
  if (guest && isId(fields.service) && !single) {
    return { ok: false, message: "Choose an active package.", errors: { service: "Choose an active package from the list." } };
  }
  // "Add guest" records an existing client: no value, nothing collected, no salesperson, confirmed straight away.
  const data = guest ? { ...fields, service: single ? single.name : fields.service, owner: UNASSIGNED, amount: 0, collected: 0, status: "confirmed" as const } : fields;
  if (data.owner !== UNASSIGNED && !(await User.exists({ username: data.owner, role: "sales", active: true }))) return { ok: false, message: "Choose a salesperson.", errors: { owner: "Choose a salesperson from the list." } };

  // A guest is a client who is not in the system yet; a name that is already a client is refused so nobody is merged or switched by mistake.
  if (guest && !id) {
    const taken = await Client.findOne({ name: new RegExp(`^${escapeRegex(data.business)}$`, "i") }).select("code").lean();
    if (taken) {
      const message = `${data.business} is already a client (${taken.code}). Start its project from Clients.`;
      return { ok: false, message, errors: { business: message } };
    }
  }

  if (data.status === "expected" && data.collected > 0) return { ok: false, message: "A client marked Not paid yet cannot have a collected amount.", errors: { status: "Money was collected, so choose Confirmed." } };

  let saved: { _id: unknown; saleCode: string; clientCode: string; status: string; guest?: boolean } | null;
  let goesToChanged = false;
  if (id) {
    const before = isId(id) ? await ManualSale.findById(id).lean() : null;
    if (!before) return fail("That sale was not found.");
    if (before.guest) return fail("A guest client is managed from Leads, Guest.");
    if ((before.payments ?? []).length > 0 && data.status !== "confirmed") return { ok: false, message: "This sale has payments.", errors: { status: "A sale with payments must stay confirmed." } };
    // Once receipts exist, the collected total only changes through "Add payment".
    const collected = (before.payments ?? []).length > 0 ? before.collected : data.collected;
    if (cents(data.amount) < cents(collected)) return { ok: false, message: "The sale value is below what was collected.", errors: { amount: `The sale value can't be less than the ${formatMoney(before.collected)} already collected.` } };
    goesToChanged = before.goesTo !== data.goesTo;
    await ManualSale.updateOne({ _id: id }, { ...data, collected });
    saved = { _id: before._id, saleCode: before.saleCode, clientCode: before.clientCode, status: before.status, guest: Boolean(before.guest) };
  } else {
    const created = await ManualSale.create({ ...data, ...(guest ? { guest: true } : {}), payments: [], saleCode: manualSaleCode(await nextSeq("manualSale")) });
    saved = { _id: created._id, saleCode: created.saleCode, clientCode: "", status: "pending", guest };
  }
  if (data.status === "confirmed" && saved.status !== "confirmed") {
    await joinPayingClients({ ...saved, ...data }, admin.username);
    await openingReceipt(saved._id);
  } else if (data.status === "confirmed" && (goesToChanged || data.goesTo === "own")) {
    // The sale was confirmed earlier and "Goes to" changed since: show or hide the client for the right teams.
    await joinPayingClients({ ...saved, ...data }, admin.username);
  }
  if (data.status === "expected" && (saved.status !== "expected" || goesToChanged)) await joinPayingClients({ ...saved, ...data }, admin.username, "expected");
  if (saved.status === "expected" && (data.status === "rejected" || data.status === "pending")) await cancelExpectedClient(saved.saleCode);
  await writeAudit(admin.username, id ? "sale.manual.updated" : "sale.manual.created", { business: data.business, amount: data.amount });
  refresh();
  if (guest) {
    revalidatePath("/leads");
    return done("Guest client added.");
  }
  redirect("/approvals?status=manual");
}

export async function setManualSaleStatusAction(id: string, status: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  if (!(MANUAL_SALE_STATUSES as readonly string[]).includes(status)) return fail("Choose a valid status.");
  await connectDb();
  const sale = isId(id) ? await ManualSale.findById(id).lean() : null;
  if (!sale) return fail("That sale was not found.");
  if (status === "expected" && sale.collected > 0) return fail("Money was already collected for this sale, so it is confirmed.");
  if ((sale.payments ?? []).length > 0 && status !== "confirmed") return fail("A sale with payments must stay confirmed.");
  await ManualSale.updateOne({ _id: id }, { status });
  if (status === "confirmed" && sale.status !== "confirmed") {
    await joinPayingClients(sale, admin.username);
    await openingReceipt(sale._id);
  }
  if (status === "expected" && sale.status !== "expected") await joinPayingClients(sale, admin.username, "expected");
  if (sale.status === "expected" && (status === "rejected" || status === "pending")) await cancelExpectedClient(sale.saleCode);
  await writeAudit(admin.username, "sale.manual.status", { id, status });
  refresh();
  if (status === "expected") return done(`${sale.business} is marked Not paid yet. The project can start.`);
  if (status === "rejected" && sale.status === "expected") return done(`${sale.business} was cancelled. A project already started stays in Projects.`);
  return done(status === "confirmed" ? `Confirmed. ${sale.business} is now a client.` : `Marked ${status}.`);
}

export async function deleteManualSaleAction(id: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  const sale = isId(id) ? await ManualSale.findById(id).select("payments saleCode").lean() : null;
  if (!sale) return fail("That sale was not found.");
  if ((sale.payments ?? []).length > 0) return fail("This sale already has receipts, so it can't be deleted.");
  // An expected client was made by this sale and goes with it, unless the work already started.
  const early = await Client.findOne({ leadId: sale.saleCode, early: true, stage: { $ne: "confirmed" } }).select("code name").lean();
  if (early && (await Project.exists({ clientCode: early.code }))) return fail(`${early.name} already has a project, so this can't be deleted. Cancel it instead.`);
  if (early) {
    await Client.deleteOne({ code: early.code });
    // A special client that was moved here goes back to the Special Clients list.
    await SpecialClient.updateOne({ clientCode: early.code, moved: true }, { moved: false, clientCode: "" });
  }
  await ManualSale.deleteOne({ _id: id });
  await writeAudit(admin.username, "sale.manual.deleted", { id });
  refresh();
  return done("Sale deleted.");
}

/** Removes a guest client added by mistake, together with its client record, unless a project was already started for it. */
export async function deleteGuestAction(id: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  const sale = isId(id) ? await ManualSale.findOne({ _id: id, guest: true }).select("business clientCode").lean() : null;
  if (!sale) return fail("That guest was not found.");
  if (sale.clientCode && (await Project.exists({ clientCode: sale.clientCode }))) return fail("A project was already started for this guest, so it can't be removed.");
  if (sale.clientCode) await Client.deleteOne({ code: sale.clientCode, guest: true });
  await ManualSale.deleteOne({ _id: sale._id });
  await writeAudit(admin.username, "sale.guest.deleted", { business: sale.business });
  refresh();
  revalidatePath("/leads");
  revalidatePath("/clients");
  return done("Guest removed.");
}

/** Adds one payment to a confirmed sale. The first payment of an expected client confirms them. Its receipt is made from it and the collected total goes up. */
export async function addSalePaymentAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const parsed = salePaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const input = parsed.data;
  await connectDb();
  const sale = isId(input.id) ? await ManualSale.findById(input.id).lean() : null;
  if (!sale) return fail("That sale was not found.");
  if (sale.status !== "confirmed" && sale.status !== "expected") return fail("Confirm the sale before recording payments.");
  const amount = round2(input.amount);
  const balance = cents(sale.amount) - cents(sale.collected);
  if (cents(amount) > balance) return { ok: false, message: "The payment is more than the balance.", errors: { amount: `The balance is only ${formatMoney(balance / 100)}.` } };

  if ((sale.payments ?? []).some((p) => cents(p.amount) === cents(amount) && p.date === input.date && p.transactionId === input.transactionId)) {
    const message = "This payment is already saved: same amount, date and reference no.";
    return { ok: false, message, errors: { transactionId: message } };
  }

  // The next number after the highest one used, so a removed payment never leaves two with the same number.
  const receiptNo = `${sale.saleCode}-R${Math.max(0, ...(sale.payments ?? []).map((p) => Number(p.receiptNo.split("-R").pop()) || 0)) + 1}`;
  // Matching on the collected total means two payments saved at once cannot both pass the balance check.
  const result = await ManualSale.updateOne(
    { _id: sale._id, collected: sale.collected, status: sale.status },
    { $push: { payments: { receiptNo, amount, date: input.date, method: input.method, transactionId: input.transactionId } }, $set: { collected: round2(sale.collected + amount), status: "confirmed" } }
  );
  if (!result.matchedCount) return fail("Another payment was just saved for this sale. Please try again.");
  if (sale.status === "expected") await joinPayingClients(sale, admin.username);
  await writeAudit(admin.username, "sale.manual.payment", { saleCode: sale.saleCode, receiptNo, amount });
  refresh();
  return done(cents(amount) === balance ? `${receiptNo} saved. ${sale.business} has paid in full.` : `${receiptNo} saved.`);
}

const sameName = (name: string) => new RegExp(`^${escapeRegex(name)}$`, "i");

/** Sets the price of a converted lead that has no quotation, so its payments can be recorded in Finance. Gives back the client's code, or nothing when there is no such lead or it already has a price. */
async function priceConvertedLead(leadId: string | undefined, data: { business: string; service: string; amount: number; expectedMonth: string; goesTo: "project" | "marketing" | "both" }, person: Record<string, string>, adminName: string): Promise<string> {
  const lead = await Lead.findOne({ ...(leadId ? { leadId } : { business: sameName(data.business) }), status: "Converted", clientCode: { $gt: "" } }).lean();
  if (!lead || (await Quotation.exists({ leadId: lead.leadId })) || (await ManualSale.exists({ clientCode: lead.clientCode, status: { $ne: "rejected" } }))) return "";
  await addLeadClient(lead);
  await ManualSale.create({
    ...data, business: lead.business, leadId: lead.leadId, clientCode: lead.clientCode, date: todayISO(), owner: lead.owner === adminName ? UNASSIGNED : lead.owner,
    collected: 0, status: "expected", payments: [], saleCode: manualSaleCode(await nextSeq("manualSale")),
  });
  const workType = data.goesTo === "marketing" ? "marketing" : data.goesTo === "both" ? "both" : "software";
  await Client.updateOne({ code: lead.clientCode, stage: { $ne: "confirmed" } }, { stage: "expected", service: data.service, workType });
  // The lead's own details stay; what was typed here only fills the empty ones.
  for (const [key, value] of Object.entries(person)) if (value) await Client.updateOne({ code: lead.clientCode, [key]: { $in: ["", null] } }, { [key]: value });
  return lead.clientCode;
}

/**
 * "Add client": a client the Super Admin knows is coming but who has not paid. It is saved as an expected sale, so the price shows in
 * Finance as money still to come (never as income) and the project can start. With an `id` it changes an expected client.
 */
export async function saveExpectedClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const parsed = expectedClientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, leadId, contactName, contactTitle, phone, email, address, ...data } = parsed.data;
  const person = { contactName, contactTitle, phone, email, address };
  await connectDb();
  // "In installments": the parts are checked before anything is saved, and the first due date is when the first payment is expected.
  const read = !id && formData.get("pay") === "installments" ? readPlan(formData, cents(data.amount)) : null;
  if (read && !("plan" in read)) return { ok: false, ...read };
  const plan = read?.plan ?? [];
  if (plan[0]) data.expectedMonth = plan[0].dueDate.slice(0, 7);
  let code = "";
  const taken = (message: string): ActionState => ({ ok: false, message, errors: { business: message } });

  if (id) {
    const sale = isId(id) ? await ManualSale.findOne({ _id: id, status: "expected" }).select("saleCode clientCode").lean() : null;
    if (!sale) return fail("Only a client who has not paid yet can be changed here.");
    if (await Client.exists({ name: sameName(data.business), code: { $ne: sale.clientCode } })) return taken(`Another client is already called ${data.business}.`);
    await ManualSale.updateOne({ _id: id }, data);
    const workType = data.goesTo === "marketing" ? "marketing" : data.goesTo === "both" ? "both" : "software";
    const made = await Client.updateOne({ code: sale.clientCode, leadId: sale.saleCode }, { name: data.business, service: data.service, workType });
    if (made.matchedCount) await Project.updateMany({ clientCode: sale.clientCode }, { clientName: data.business });
  } else if ((code = await priceConvertedLead(leadId, data, person, admin.username))) {
    // Done: the name (or the row it was opened from) is a converted lead, so the price was added to the client it already has.
  } else {
    const lead = await Lead.findOne({ ...(leadId ? { leadId } : { business: sameName(data.business) }), status: "Converted" }).select("leadId").lean();
    if (lead) return taken(`${data.business} already has a price. Use Add payment beside them in Finance, Clients.`);
    const known = await Client.findOne({ name: sameName(data.business) }).select("code").lean();
    if (known) return taken(`${data.business} is already a client (${known.code}). For new work, use Sales, Approvals, Record sale.`);
    if (!contactName) return { ok: false, message: "Enter the main person of the new client.", errors: { contactName: "Enter the main person." } };
    if (!phone) return { ok: false, message: "Enter the contact number of the new client.", errors: { phone: "Enter the contact number." } };
    const sale = await ManualSale.create({ ...data, date: todayISO(), owner: UNASSIGNED, collected: 0, status: "expected", payments: [], saleCode: manualSaleCode(await nextSeq("manualSale")) });
    await joinPayingClients({ _id: sale._id, saleCode: sale.saleCode, ...data, owner: UNASSIGNED }, admin.username, "expected");
    code = (await Client.findOneAndUpdate({ leadId: sale.saleCode }, person).select("code").lean())?.code ?? "";
  }
  if (code && plan.length) await Client.updateOne({ code }, { installments: plan });
  await writeAudit(admin.username, id ? "client.expected.updated" : "client.expected.created", { business: data.business, amount: data.amount });
  refresh();
  return done(id || leadId ? `${data.business} saved.` : `${data.business} added. You can start the project now.`);
}

/** Lets the project of a converted lead start before its first payment is approved. The approval confirms the client later. */
export async function startLeadEarlyAction(leadId: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  const lead = await Lead.findOne({ leadId: String(leadId), status: "Converted", clientCode: { $gt: "" } }).lean();
  const quote = lead ? await Quotation.findOne({ leadId: lead.leadId }).select("items").lean() : null;
  if (!lead || !quote) return fail("The lead must be Converted and have a quotation.");
  const known = await Client.findOne({ code: lead.clientCode }).select("stage").lean();
  if (known && known.stage !== "cancelled") return done(`${lead.business} is already a client.`);
  const services = [...new Set(quote.items.map((i) => i.service).filter((v): v is string => !!v))];
  const workType = workTypeOf(...(services.length ? services : [lead.service]));
  if (known) await Client.updateOne({ code: lead.clientCode }, { stage: "expected" });
  else {
    await Client.create({
      code: lead.clientCode, name: lead.business, email: lead.email, phone: lead.phone, address: lead.address,
      service: services.join(", ") || lead.service, workType, leadId: lead.leadId, salesOwner: lead.owner, stage: "expected", early: true, held: true,
    });
  }
  await Lead.updateOne({ leadId: lead.leadId }, { clientRemoved: false });
  await writeAudit(admin.username, "client.expected.lead", { lead: lead.leadId });
  refresh();
  return done(`${lead.business} is back as Not paid yet. Send them to the PM or Marketing from Clients.`);
}

/** An expected client that came from a lead does not go ahead. */
export async function cancelLeadClientAction(leadId: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  if (await Payment.exists({ leadId: String(leadId), status: { $ne: "cancelled" } })) return fail("This client has a payment. Reject it under Approvals first.");
  const result = await Client.updateOne({ leadId: String(leadId), stage: "expected" }, { stage: "cancelled" });
  if (!result.matchedCount) return fail("That client was not found, or has already paid.");
  await writeAudit(admin.username, "client.expected.cancelled", { lead: leadId });
  refresh();
  return done("Client cancelled. A project already started stays in Projects.");
}

/**
 * "Move to Clients": a special client becomes a normal client with a budget, an old start date and what was already paid, so they show in
 * Clients and Finance. The Clients record made when it was sent to the PM or MD is reused with its projects; documents are kept.
 */
export async function moveSpecialClientAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const parsed = moveSpecialSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, paidDate, goesTo } = parsed.data;
  const date = parsed.data.date || todayISO();
  const service = parsed.data.service || { project: "Software development", marketing: "Marketing", both: "Software development, Marketing" }[goesTo];
  const [amount, paid] = [round2(parsed.data.amount), round2(parsed.data.paid)];
  const late = (name: string): ActionState => ({ ok: false, message: "The date cannot be in the future.", errors: { [name]: "The date cannot be in the future." } });
  if (date > todayISO()) return late("date");
  if (paid > 0 && paidDate > todayISO()) return late("paidDate");
  await connectDb();
  const special = isId(id) ? await SpecialClient.findOne({ _id: id, moved: { $ne: true } }).lean() : null;
  if (!special) return fail("That special client was not found.");
  const mirror = special.clientCode ? await Client.findOne({ code: special.clientCode }).select("code").lean() : null;
  const other = await Client.findOne({ name: sameName(special.name), code: { $ne: mirror?.code ?? "" } }).select("code").lean();
  if (other) return fail(`${special.name} is already in Clients (${other.code}). Add the budget there, then delete this special client.`);
  if (mirror && (await ManualSale.exists({ clientCode: mirror.code, status: { $ne: "rejected" } }))) return fail(`${special.name} already has a price in Finance, Clients.`);

  // One that came from Sales goes back to its lead: a quotation is the price, so no second price is made.
  const lead = mirror ? await Lead.findOne({ clientCode: mirror.code, status: "Converted" }).select("leadId").lean() : null;
  if (mirror && lead && (await Quotation.exists({ leadId: lead.leadId }))) {
    if (amount > 0 || paid > 0) return fail(`${special.name} has a quotation, and that is the price. Leave the budget and paid amount empty, then use Add payment in Finance, Clients.`);
    await Client.updateOne({ code: mirror.code }, { service, specialId: "", held: false, early: true, stage: "expected", workType: goesTo === "marketing" ? "marketing" : goesTo === "both" ? "both" : "software" });
    await SpecialClient.updateOne({ _id: id }, { moved: true });
    await writeAudit(admin.username, "special.client.moved", { code: special.code, client: mirror.code });
    refresh();
    revalidatePath("/special-clients", "layout");
    return done(`${special.name} moved back to Clients. The price is the total of the quotation.`);
  }

  const code = mirror?.code ?? clientCode(await nextSeq("client"));
  const saleCode = manualSaleCode(await nextSeq("manualSale"));
  await ManualSale.create({
    saleCode, date, business: special.name, service, owner: UNASSIGNED, amount, collected: paid, status: paid > 0 ? "confirmed" : "expected", goesTo, clientCode: code, leadId: lead?.leadId ?? "",
    expectedMonth: paid > 0 || !amount ? "" : date.slice(0, 7), payments: paid > 0 ? [{ receiptNo: `${saleCode}-R1`, amount: paid, date: paidDate, method: "", transactionId: "" }] : [],
  });
  const details = {
    service, workType: goesTo === "marketing" ? "marketing" as const : goesTo === "both" ? "both" as const : "software" as const, leadId: lead?.leadId ?? saleCode, specialId: "", held: false,
    // "early" lets its project keep the old dates.
    early: true, stage: paid > 0 ? "confirmed" as const : "expected" as const, approvedAt: new Date(`${paid > 0 ? paidDate : date}T00:00:00Z`),
  };
  if (mirror) await Client.updateOne({ code }, details);
  else await Client.create({ ...details, code, name: special.name, email: special.email, phone: special.phone, address: special.address, contactName: special.contact, salesOwner: UNASSIGNED });
  await SpecialClient.updateOne({ _id: id }, { moved: true, clientCode: code });
  await writeAudit(admin.username, "special.client.moved", { code: special.code, client: code, amount, paid });
  refresh();
  revalidatePath("/special-clients", "layout");
  return done(`${special.name} moved to Clients as ${code}.${amount ? "" : " Set the price in Finance, Clients."}`);
}
