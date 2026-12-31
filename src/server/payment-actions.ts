"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { nextSeq, saleCode } from "@/lib/counters";
import { todayISO } from "@/lib/dates";
import { done, fail, invalid } from "@/lib/form";
import { cents, formatMoney, round2 } from "@/lib/money";
import { notifyRole } from "@/lib/notify";
import { approveInvoiceAction } from "./approval-actions";
import { reservedAmount } from "@/lib/payments";
import { uploadFile } from "@/lib/uploads";
import { salePaymentSchema } from "@/schemas/manual-sale";
import { paymentSchema } from "@/schemas/payment";
import { Invoice } from "@/models/invoice";
import { Lead } from "@/models/lead";
import { Payment, type PAYMENT_TYPES } from "@/models/payment";
import { Quotation } from "@/models/quotation";
import type { ActionState } from "@/types";

type Received = { amount: number; date: string; type: (typeof PAYMENT_TYPES)[number]; method: string; transactionId: string; proofUrl: string };

/** Saves a payment on a lead's quotation with its receipt, both waiting for approval. `owner` is the salesperson it counts for. */
async function savePayment(leadId: string, owner: string, got: Received): Promise<{ error: string } | { invoiceId: string; receiptNo: string }> {
  const lead = await Lead.findOne({ leadId }).lean();
  const quote = lead ? await Quotation.findOne({ leadId }).lean() : null;
  if (!lead || !quote) return { error: "Choose a converted client with a saved quotation." };
  const { amount, date, type, method, transactionId, proofUrl } = got;
  const payment = await Payment.create({
    saleCode: saleCode(await nextSeq("sale")), owner, quoteId: quote._id, leadId: lead.leadId,
    clientCode: lead.clientCode, clientName: lead.business, amount, date, type,
    method, transactionId, proofUrl, status: "pending", approval: "pending",
  });

  const stem = lead.business.replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase() || "CLT";
  let receiptNo = "";
  let invoice: { _id: unknown } | null = null;
  for (let attempt = 0; attempt < 5 && !receiptNo; attempt += 1) {
    const sequence = (await Invoice.countDocuments({ quoteId: quote._id })) + 1 + attempt;
    const candidate = `RCP-${stem}-${String(sequence).padStart(3, "0")}`;
    try {
      invoice = await Invoice.create({
        receiptNo: candidate, paymentId: payment._id, quoteId: quote._id, quoteNumber: quote.number, quoteTotal: quote.total,
        salesOwner: owner, clientName: lead.business, clientCode: lead.clientCode,
        contact: [lead.email, lead.phone].filter(Boolean).join(" · "),
        projectDetail: quote.items.map((i) => i.packageName).join(", "),
        amount, type, method, transactionId, date,
      });
      receiptNo = candidate;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  if (!receiptNo) {
    await Payment.deleteOne({ _id: payment._id });
    return { error: "Could not create the receipt number. Please try again." };
  }
  return { invoiceId: String(invoice?._id), receiptNo };
}

export async function submitPaymentAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("payments.record");
  const parsed = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const input = parsed.data;
  const slip = formData.get("proof");
  if (!input.transactionId && !(slip instanceof File && slip.size > 0)) {
    const message = "Enter the transaction or reference no., or attach a receipt or slip.";
    return { ok: false, message, errors: { transactionId: message } };
  }

  await connectDb();
  const lead = await Lead.findOne({ leadId: input.leadId, owner: user.username, status: "Converted" }).lean();
  const quote = lead ? await Quotation.findOne({ leadId: lead.leadId }).lean() : null;
  if (!lead || !quote) return fail("Choose a converted client with a saved quotation.");

  const amount = round2(input.amount);
  if (cents(await reservedAmount(quote._id)) + cents(amount) > cents(quote.total)) {
    const message = "Payment exceeds the remaining quotation balance, including pending receipts.";
    return { ok: false, message, errors: { amount: message } };
  }

  const proof = await uploadFile(formData.get("proof"), "payment-proofs", { images: true, pdf: true, maxMb: 5, what: "receipt" });
  if (proof.error) return fail(proof.error);
  const saved = await savePayment(lead.leadId, user.username, { ...input, amount, proofUrl: proof.url ?? "" });
  if ("error" in saved) return fail(saved.error);
  const { receiptNo } = saved;

  const own = user.role === "superadmin";
  if (own) {
    const approved = await approveInvoiceAction(saved.invoiceId);
    if (!approved.ok) return approved;
  } else {
    await notifyRole("superadmin", `${user.username} submitted a payment of ${formatMoney(amount)} for ${lead.business}. Review it under Approvals.`, "/approvals");
  }
  await writeAudit(user.username, "payment.submitted", { receiptNo, amount });
  revalidatePath("/payments");
  revalidatePath("/approvals");
  redirect(own ? "/payments?own=1" : "/payments");
}

/**
 * The Super Admin records a payment of a client that came through Sales, from Finance or the project page. It counts for the
 * client's salesperson and is approved at once, so it is income straight away and the client is confirmed. `id` is the lead.
 */
export async function recordLeadPaymentAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  const parsed = salePaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, date, method, transactionId } = parsed.data;
  const amount = round2(parsed.data.amount);
  if (date > todayISO()) return { ok: false, message: "Payment date cannot be in the future.", errors: { date: "Payment date cannot be in the future." } };
  await connectDb();
  const lead = await Lead.findOne({ leadId: id, status: "Converted" }).select("leadId owner business").lean();
  const quote = lead ? await Quotation.findOne({ leadId: id }).select("total").lean() : null;
  if (!lead || !quote) return fail("This client has no quotation yet.");
  const [reserved, before] = await Promise.all([reservedAmount(quote._id), Payment.countDocuments({ quoteId: quote._id, status: { $ne: "cancelled" } })]);
  if (cents(reserved) + cents(amount) > cents(quote.total)) {
    const message = `Only ${formatMoney(quote.total - reserved)} is left to pay, with payments waiting for approval.`;
    return { ok: false, message, errors: { amount: message } };
  }
  if (await Payment.exists({ quoteId: quote._id, status: { $ne: "cancelled" }, amount, date, transactionId })) {
    const message = "This payment is already saved: same amount, date and reference no.";
    return { ok: false, message, errors: { transactionId: message } };
  }
  const type = before === 0 ? (cents(amount) === cents(quote.total) ? "Full payment" : "First installment") : before === 1 ? "Second installment" : "Other installment";
  const saved = await savePayment(id, lead.owner, { amount, date, type, method, transactionId, proofUrl: "" });
  if ("error" in saved) return fail(saved.error);
  const approved = await approveInvoiceAction(saved.invoiceId);
  if (!approved.ok) return approved;
  await writeAudit(admin.username, "payment.recorded", { receiptNo: saved.receiptNo, amount, owner: lead.owner });
  return done(`${formatMoney(amount)} from ${lead.business} saved as ${saved.receiptNo}.`);
}
