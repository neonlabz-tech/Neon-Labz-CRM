"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { done, fail } from "@/lib/form";
import { cents, formatMoney } from "@/lib/money";
import { notifyUsers } from "@/lib/notify";
import { isId } from "@/lib/project-access";
import { deleteFromR2 } from "@/lib/r2";
import { Client } from "@/models/client";
import { Invoice } from "@/models/invoice";
import { ManualSale } from "@/models/manual-sale";
import { Payment } from "@/models/payment";
import type { ActionState } from "@/types";

/** With no payment left the client is "Not paid yet" again. The project and the client stay. */
async function backToUnpaid(code: string) {
  if (!code) return;
  const [sale, payment] = await Promise.all([
    ManualSale.exists({ clientCode: code, status: "confirmed" }),
    Payment.exists({ clientCode: code, status: "confirmed" }),
  ]);
  if (!sale && !payment) await Client.updateOne({ code, stage: { $nin: ["cancelled", "expected"] } }, { stage: "expected", early: true });
}

/** Removes a payment saved by mistake, for example twice. `id` is the sale (with the receipt number) or the payment of a client that came through Sales. */
export async function removePaymentAction(source: "sale" | "lead", id: string, receiptNo: string): Promise<ActionState> {
  const admin = await requireAction("payments.approve");
  if (!isId(id)) return fail("That payment was not found.");
  await connectDb();
  const gone = "That payment was already removed.";
  let amount = 0;
  let name = "";

  if (source === "sale") {
    const sale = await ManualSale.findById(id).select("business saleCode status collected payments clientCode expectedMonth").lean();
    const index = (sale?.payments ?? []).findIndex((p) => p.receiptNo === receiptNo);
    if (!sale || index < 0) return fail(gone);
    const left = sale.payments.filter((_, i) => i !== index);
    const collected = left.reduce((s, p) => s + cents(p.amount), 0) / 100;
    // Matching on what was read means a payment saved at the same moment is not lost.
    const result = await ManualSale.updateOne(
      { _id: sale._id, collected: sale.collected, payments: { $size: sale.payments.length }, [`payments.${index}.receiptNo`]: receiptNo },
      { payments: left, collected, ...(left.length === 0 ? { status: "expected", expectedMonth: sale.expectedMonth || todayISO().slice(0, 7) } : {}) }
    );
    if (!result.matchedCount) return fail("The payments of this client just changed. Please try again.");
    if (left.length === 0) await backToUnpaid(sale.clientCode);
    amount = sale.payments[index]?.amount ?? 0;
    name = sale.business;
  } else {
    // The record is kept as cancelled; only its receipt goes.
    const payment = await Payment.findOneAndUpdate({ _id: id, status: "confirmed" }, { status: "cancelled" }).lean();
    if (!payment) return fail(gone);
    const invoice = await Invoice.findOneAndDelete({ paymentId: payment._id }).lean();
    if (invoice?.pdfUrl) await deleteFromR2(invoice.pdfUrl);
    await backToUnpaid(payment.clientCode);
    amount = payment.amount;
    name = payment.clientName;
    if (payment.owner !== admin.username) await notifyUsers([payment.owner], `The Super Admin removed a payment of ${formatMoney(amount)} for ${name}, because it was saved by mistake.`, "/payments");
  }
  await writeAudit(admin.username, "payment.removed", { source, id, receiptNo, amount, name });
  for (const path of ["/finance", "/finance/clients", "/finance/installments", "/finance/revenue", "/clients", "/approvals", "/payments", "/projects", "/dashboard"]) revalidatePath(path);
  return done(`${formatMoney(amount)} from ${name} was removed.`);
}
