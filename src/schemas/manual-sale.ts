import { z } from "zod";
import { cents } from "@/lib/money";
import { EMAIL_ERROR, PHONE_ERROR, formatPhone, validEmail, validPhone } from "@/lib/phone";
import { ISO_DATE } from "@/lib/dates";
import { GOES_TO, MANUAL_SALE_STATUSES, UNASSIGNED } from "@/models/manual-sale";

const money = (message: string) => z.coerce.number({ error: message }).min(0, message).max(1_000_000_000, message);

export const manualSaleSchema = z
  .object({
    id: z.string().optional(),
    business: z.string().trim().min(1, "Client is required.").max(160),
    date: z.string().regex(ISO_DATE, "Sale date is required."),
    service: z.string().trim().min(1, "Service or package is required.").max(160),
    owner: z.string().trim().min(1, "Choose a salesperson."),
    amount: money("Sale value must be zero or more."),
    collected: money("Collected amount must be zero or more.").default(0),
    status: z.enum(MANUAL_SALE_STATUSES, "Choose a status."),
    goesTo: z.enum(GOES_TO, "Choose who handles this sale."),
    guest: z.literal("1").optional(),
  })
  .refine((v) => v.collected <= v.amount, { path: ["collected"], message: "Collection cannot exceed the sale value." })
  .refine((v) => v.goesTo !== "own" || v.owner === UNASSIGNED, { path: ["goesTo"], message: "Only an unassigned sale can be handled by the Super Admin." });

/** "Add client": a client who is expected but has not paid yet. */
export const expectedClientSchema = z.object({
  id: z.string().optional(),
  leadId: z.string().max(40).optional(),
  business: z.string().trim().min(1, "Client name is required.").max(160),
  service: z.string().trim().min(1, "Service or package is required.").max(160),
  amount: money("Enter the project price.").refine((v) => v > 0, "Enter the project price."),
  expectedMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month you expect the first payment."),
  goesTo: z.enum(["project", "marketing", "both"], "Choose who does the work."),
  contactName: z.string().trim().max(120).default(""),
  contactTitle: z.string().trim().max(120).default(""),
  phone: z.string().trim().max(20).refine((v) => !v || validPhone(v), PHONE_ERROR).transform((v) => (v ? formatPhone(v) : "")).default(""),
  email: z.string().trim().max(160).refine((v) => !v || validEmail(v), EMAIL_ERROR).default(""),
  address: z.string().trim().max(300).default(""),
});

/** "Move to Clients": a special client becomes a normal client. The budget and dates of work agreed earlier can be filled in now or later. */
export const moveSpecialSchema = z.object({
  id: z.string().min(1),
  service: z.string().trim().max(160).default(""),
  amount: money("Enter the project budget, or leave it empty."),
  date: z.string().regex(ISO_DATE, "Choose the date the work was agreed.").or(z.literal("")).default(""),
  paid: money("Enter the amount already paid, or 0."),
  paidDate: z.string().regex(ISO_DATE, "Choose the payment date.").or(z.literal("")).default(""),
  goesTo: z.enum(["project", "marketing", "both"], "Choose who does the work."),
}).refine((v) => cents(v.paid) <= cents(v.amount), { path: ["paid"], message: "The paid amount is more than the budget." })
  .refine((v) => v.paid === 0 || v.paidDate !== "", { path: ["paidDate"], message: "Choose the date this was paid." });

export const salePaymentSchema = z.object({
  id: z.string().min(1),
  amount: z.coerce.number({ error: "Enter the amount received." }).positive("The amount must be more than zero."),
  date: z.string().regex(ISO_DATE, "Payment date is required."),
  method: z.string({ message: "Enter the payment method." }).trim().min(1, "Enter the payment method.").max(60),
  transactionId: z.string({ message: "Enter the transaction or reference no." }).trim().min(1, "Enter the transaction or reference no.").max(80),
});
