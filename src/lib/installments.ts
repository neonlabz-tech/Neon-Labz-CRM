import { ISO_DATE } from "./dates";
import { cents, formatMoney, round2 } from "./money";

export type Installment = { label: string; amount: number; dueDate: string };
export type InstallmentState = Installment & { paid: number; left: number; status: "paid" | "late" | "part" | "upcoming" };

export const MAX_INSTALLMENTS = 12;

/** Payments fill the installments in date order, so nobody has to match a payment to an installment by hand. */
export function installmentStates(plan: readonly Installment[], totalPaid: number, today: string): InstallmentState[] {
  let pool = cents(totalPaid);
  return [...plan].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((item) => {
    const paid = Math.min(pool, cents(item.amount));
    pool -= paid;
    const left = cents(item.amount) - paid;
    return { label: item.label, amount: item.amount, dueDate: item.dueDate, paid: paid / 100, left: left / 100, status: left === 0 ? "paid" : item.dueDate < today ? "late" : paid > 0 ? "part" : "upcoming" };
  });
}

/** Reads the installment rows of a form and checks them against the price (in cents), so the plan and the balance never disagree. */
export function readPlan(formData: FormData, price: number): { plan: Installment[] } | { message: string; errors?: Record<string, string> } {
  const count = Number(formData.get("count"));
  if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) return { message: `Add 1 to ${MAX_INSTALLMENTS} installments.` };
  const plan: Installment[] = [];
  const errors: Record<string, string> = {};
  for (let i = 0; i < count; i += 1) {
    const label = String(formData.get(`label_${i}`) ?? "").trim().slice(0, 60) || `Installment ${i + 1}`;
    const amount = round2(Number(formData.get(`amount_${i}`)));
    const dueDate = String(formData.get(`due_${i}`) ?? "");
    if (!(amount > 0)) errors[`amount_${i}`] = "Enter an amount.";
    if (!ISO_DATE.test(dueDate)) errors[`due_${i}`] = "Choose a due date.";
    plan.push({ label, amount, dueDate });
  }
  const problem = Object.values(errors)[0];
  if (problem) return { message: problem, errors };
  const total = plan.reduce((s, p) => s + cents(p.amount), 0);
  if (total !== price) return { message: `The installments add up to ${formatMoney(total / 100)}, but the price is ${formatMoney(price / 100)}.` };
  return { plan: plan.sort((a, b) => a.dueDate.localeCompare(b.dueDate)) };
}

/** Splits a price into equal parts; the last one takes the rounding, so the parts always add up to the price. */
export function splitEvenly(price: number, count: number): number[] {
  const part = Math.floor(cents(price) / count);
  return Array.from({ length: count }, (_, i) => round2((i === count - 1 ? cents(price) - part * (count - 1) : part) / 100));
}

/** The same day in a later month (31 January + 1 month is the last day of February). */
export function addMonths(iso: string, months: number): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
