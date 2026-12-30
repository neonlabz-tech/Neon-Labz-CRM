"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { done, fail } from "@/lib/form";
import { cents } from "@/lib/money";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { workTypeOf } from "@/lib/work-type";
import { Quotation } from "@/models/quotation";
import { deleteFromR2 } from "@/lib/r2";
import { reservedAmount } from "@/lib/payments";
import { Client } from "@/models/client";
import { Invoice } from "@/models/invoice";
import { Lead } from "@/models/lead";
import { Payment } from "@/models/payment";
import type { ActionState } from "@/types";

function refresh() {
  for (const path of ["/approvals", "/payments", "/clients", "/dashboard", "/finance", "/finance/clients", "/finance/revenue"]) revalidatePath(path);
}

export async function approveInvoiceAction(invoiceId: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) return fail("That invoice was not found.");
  if (invoice.approval === "approved") return done("Already approved.");
  const payment = await Payment.findById(invoice.paymentId);
  if (!payment || payment.status === "cancelled") return fail("This payment was cancelled.");

  const others = await reservedAmount(payment.quoteId, payment._id);
  if (cents(others) + cents(payment.amount) > cents(invoice.quoteTotal)) {
    return fail("Cannot confirm. Receipts would exceed the quotation total.");
  }

  const oldPdf = invoice.pdfUrl;
  invoice.pdfUrl = "";
  invoice.approval = "approved";
  invoice.approvedBy = admin.username;
  invoice.approvedAt = new Date();
  payment.status = "confirmed";
  payment.approval = "approved";
  await Promise.all([invoice.save(), payment.save()]);
  if (oldPdf) await deleteFromR2(oldPdf);

  const lead = await Lead.findOne({ leadId: payment.leadId }).lean();
  const quote = await Quotation.findById(payment.quoteId).select("items").lean();
  const services = [...new Set((quote?.items ?? []).map((i) => i.service).filter((v): v is string => !!v))];
  const workType = workTypeOf(...(services.length ? services : [lead?.service]));
  const existed = await Client.findOne({ code: payment.clientCode }).select("stage held workType").lean();
  // The team the Super Admin already chose is kept.
  const team = existed && !existed.held && existed.workType ? existed.workType : workType;
  // An expected client (or one that was cancelled) is confirmed by this payment, from today.
  const confirmedNow = Boolean(existed?.stage && existed.stage !== "confirmed");
  await Client.updateOne(
    { code: payment.clientCode },
    {
      // The details of a client who is already there may have been edited since, so a payment never writes over them.
      $set: { workType: team, leadId: payment.leadId, salesOwner: payment.owner, stage: "confirmed", ...(confirmedNow ? { approvedAt: new Date() } : {}) },
      $setOnInsert: {
        name: payment.clientName, contactName: lead?.contactName ?? "", contactTitle: lead?.contactTitle ?? "", email: lead?.email ?? "", phone: lead?.phone ?? "", address: lead?.address ?? "",
        service: services.join(", ") || lead?.service || "", held: true, ...(confirmedNow ? {} : { approvedAt: new Date() }),
      },
    },
    { upsert: true }
  );

  if (invoice.salesOwner !== admin.username) await notifyUsers([invoice.salesOwner], `The Super Admin approved the payment for ${invoice.clientName}. Receipt ${invoice.receiptNo} is ready.`, "/payments");
  // The PM and Marketing are told when the Super Admin sends them the client, never about payments.
  if (!existed || existed.held) await notifyRole("superadmin", `${invoice.clientName} paid. Open Clients to choose who does the work.`, "/clients");
  await writeAudit(admin.username, "payment.approved", { receiptNo: invoice.receiptNo });
  refresh();
  return done(`${invoice.receiptNo} approved. ${invoice.clientName} is now a client.`);
}

export async function cancelPaymentAction(invoiceId: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  await connectDb();
  const invoice = await Invoice.findById(invoiceId).select("approval paymentId receiptNo pdfUrl salesOwner clientName").lean();
  if (!invoice) return fail("That invoice was not found.");
  if (invoice.approval === "approved") return fail("An approved payment cannot be cancelled.");
  await Payment.updateOne({ _id: invoice.paymentId }, { status: "cancelled" });
  await Invoice.deleteOne({ _id: invoiceId });
  if (invoice.pdfUrl) await deleteFromR2(invoice.pdfUrl);
  await notifyUsers([invoice.salesOwner], `The Super Admin rejected the payment for ${invoice.clientName} (${invoice.receiptNo}). You can submit it again.`, "/payments");
  await writeAudit(admin.username, "payment.cancelled", { receiptNo: invoice.receiptNo });
  refresh();
  return done("Payment rejected.");
}
