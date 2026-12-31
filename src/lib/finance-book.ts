import "server-only";
import { manualCollected, manualCollections } from "./manual-sales";
import { installmentStates, type Installment } from "./installments";
import { round2 } from "./money";
import { Client } from "@/models/client";
import { Expense, Payroll, Revenue } from "@/models/finance";
import { Lead } from "@/models/lead";
import { ManualSale } from "@/models/manual-sale";
import { Payment } from "@/models/payment";
import { Project } from "@/models/project";
import { Quotation } from "@/models/quotation";

export type BookStatus = "expected" | "confirmed" | "cancelled";
/** A payment already received. `id` is the sale or the payment record; `receiptNo` picks the payment inside a sale. */
export type BookPayment = { id: string; receiptNo: string; amount: number; date: string; method: string; reference: string };
/** One piece of work a client buys: its price, what came in and what is still to come. */
export type BookRow = {
  key: string; name: string; clientCode: string; service: string; status: BookStatus;
  price: number; paid: number; balance: number;
  payments: BookPayment[];
  /** Sent in by sales and not approved yet. */
  waiting: number;
  expectedMonth: string; late: boolean;
  /** The next unpaid installment, when the client has a payment plan. */
  next: { label: string; dueDate: string; left: number } | null;
  /** The client's installments, with the price and payments of all their work together (a plan belongs to the client). */
  plan?: { items: Installment[]; price: number; paid: number };
  /** The client is on the Clients page, so a project can start. */
  canStart: boolean; projectCode: string;
  /** No price yet: a converted lead with no quotation, or a special client moved here before the price was known. */
  noPrice: boolean;
  source: "sale" | "lead"; saleId: string; saleCode: string; leadId: string; goesTo: string; createdAt: number;
};

/** Every client with a price: manual sales (with the expected clients) and converted leads, with the total of their quotation or no price yet. Guests have no price, so they are left out. `code` reads one client only. */
export async function clientBook(today: string, code = ""): Promise<BookRow[]> {
  const [sales, leads] = await Promise.all([
    ManualSale.find({ ...(code ? { clientCode: code } : {}), guest: { $ne: true }, $or: [{ status: { $ne: "rejected" } }, { clientCode: { $gt: "" } }] }).select("saleCode business service amount collected status goesTo expectedMonth clientCode leadId payments createdAt").lean(),
    Lead.find({ status: "Converted", clientCode: code || { $gt: "" } }).select("leadId business service clientCode updatedAt").lean(),
  ]);
  const quotes = await Quotation.find({ leadId: { $in: leads.map((l) => l.leadId) } }).select("leadId total items createdAt").lean();
  const [sums, clients, received] = await Promise.all([
    Payment.aggregate<{ _id: unknown; paid: number; waiting: number }>([
      { $match: { quoteId: { $in: quotes.map((q) => q._id) }, status: { $ne: "cancelled" } } },
      { $group: { _id: "$quoteId", paid: { $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, "$amount", 0] } }, waiting: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, "$amount", 0] } } } },
    ]),
    Client.find({ code: { $in: [...sales.map((s) => s.clientCode), ...leads.map((l) => l.clientCode)].filter(Boolean) } }).select("code stage installments specialId").lean(),
    Payment.find({ quoteId: { $in: quotes.map((q) => q._id) }, status: "confirmed" }).select("quoteId amount date method transactionId type").sort({ date: 1, _id: 1 }).lean(),
  ]);
  const projects = await Project.find({ clientCode: { $in: clients.map((c) => c.code) }, archived: false }).select("clientCode code").lean();
  const stageOf = new Map(clients.map((c) => [c.code, c.stage ?? "confirmed"]));
  const projectOf = new Map(projects.map((p) => [p.clientCode, p.code]));
  const sumOf = new Map(sums.map((s) => [String(s._id), s]));
  const leadOf = new Map(leads.map((l) => [l.leadId, l]));
  const time = (value: unknown) => (value instanceof Date ? value.getTime() : 0);
  const canStart = (code: string) => stageOf.has(code) && stageOf.get(code) !== "cancelled";

  const fromSales = sales.map((s): BookRow => {
    const status: BookStatus = s.status === "rejected" ? "cancelled" : s.status === "confirmed" ? "confirmed" : "expected";
    const month = s.expectedMonth ?? "";
    return {
      key: s.saleCode, name: s.business, clientCode: s.clientCode, service: s.service, status, price: s.amount, paid: s.collected, balance: Math.max(0, round2(s.amount - s.collected)), waiting: 0, next: null,
      payments: (s.payments ?? []).map((p) => ({ id: String(s._id), receiptNo: p.receiptNo, amount: p.amount, date: p.date, method: p.method, reference: p.transactionId })),
      expectedMonth: month, late: status === "expected" && Boolean(month) && month < today.slice(0, 7), canStart: canStart(s.clientCode), projectCode: projectOf.get(s.clientCode) ?? "",
      noPrice: s.amount === 0 && s.status === "expected", source: "sale", saleId: String(s._id), saleCode: s.saleCode, leadId: "", goesTo: s.goesTo ?? "project", createdAt: time((s as { createdAt?: Date }).createdAt),
    };
  });
  const active = sales.filter((s) => s.status !== "rejected");
  const fromLeads = quotes.flatMap((q): BookRow[] => {
    const lead = leadOf.get(q.leadId);
    if (!lead) return [];
    const money = sumOf.get(String(q._id));
    const paid = money?.paid ?? 0;
    // The Super Admin already set this price in Finance and it is paid there, so a later quotation does not count it twice.
    if (!money && active.some((s) => s.leadId === lead.leadId)) return [];
    return [{
      key: lead.leadId, name: lead.business, clientCode: lead.clientCode, service: [...new Set(q.items.map((i) => i.service).filter(Boolean))].join(", ") || lead.service,
      status: paid > 0 ? "confirmed" : stageOf.get(lead.clientCode) === "cancelled" ? "cancelled" : "expected",
      price: q.total, paid, balance: Math.max(0, round2(q.total - paid)), waiting: money?.waiting ?? 0, expectedMonth: "", late: false, next: null,
      payments: received.filter((p) => String(p.quoteId) === String(q._id)).map((p) => ({ id: String(p._id), receiptNo: "", amount: p.amount, date: p.date, method: p.method, reference: p.transactionId })),
      canStart: canStart(lead.clientCode), projectCode: projectOf.get(lead.clientCode) ?? "",
      noPrice: false, source: "lead", saleId: "", saleCode: "", leadId: lead.leadId, goesTo: "", createdAt: time((q as { createdAt?: Date }).createdAt),
    }];
  });
  const quoted = new Set(quotes.map((q) => q.leadId));
  const priced = new Set(active.map((s) => s.clientCode));
  const unpriced = leads.filter((l) => !quoted.has(l.leadId) && !priced.has(l.clientCode)).map((lead): BookRow => ({
    key: lead.leadId, name: lead.business, clientCode: lead.clientCode, service: lead.service, status: stageOf.get(lead.clientCode) === "cancelled" ? "cancelled" : "expected",
    price: 0, paid: 0, balance: 0, payments: [], waiting: 0, next: null, expectedMonth: "", late: false, canStart: canStart(lead.clientCode), projectCode: projectOf.get(lead.clientCode) ?? "",
    noPrice: true, source: "lead", saleId: "", saleCode: "", leadId: lead.leadId, goesTo: lead.service === "Marketing" ? "marketing" : lead.service === "Both" ? "both" : "project", createdAt: time((lead as { updatedAt?: Date }).updatedAt),
  }));
  // A special client is free, so it is not here, unless money did come in.
  const special = new Set(clients.filter((c) => c.specialId).map((c) => c.code));
  const rows = [...fromSales, ...fromLeads, ...unpriced].filter((r) => !special.has(r.clientCode) || r.paid > 0 || r.waiting > 0);
  // A plan belongs to the client, so everything the client paid counts towards it.
  for (const client of clients) {
    const mine = rows.filter((r) => r.clientCode === client.code && r.status !== "cancelled");
    const items = (client.installments ?? []).map((i) => ({ label: i.label, amount: i.amount, dueDate: i.dueDate }));
    const plan = { items, price: round2(mine.reduce((s, r) => s + r.price, 0)), paid: round2(mine.reduce((s, r) => s + r.paid, 0)) };
    for (const row of mine) row.plan = plan;
    if (!items.length) continue;
    const states = installmentStates(items, plan.paid, today);
    const next = states.find((s) => s.left > 0);
    if (!next) continue;
    for (const row of mine) {
      if (row.balance <= 0) continue;
      row.next = { label: next.label, dueDate: next.dueDate, left: next.left };
      row.late = next.status === "late";
      row.expectedMonth = next.dueDate.slice(0, 7);
    }
  }
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

/** Money received and money spent in a period (`date` is the period filter from lib/finance, or nothing for all time). Only real, dated money counts. */
export async function moneyFor(date?: unknown): Promise<{ received: number; spent: number; profit: number }> {
  const match = date ? { date } : {};
  const total = { $group: { _id: null, n: { $sum: "$amount" } } };
  const [other, sales, manual, expenses, salaries] = await Promise.all([
    Revenue.aggregate<{ n: number }>([{ $match: match }, total]),
    Payment.aggregate<{ n: number }>([{ $match: { status: "confirmed", ...match } }, total]),
    manualCollected(date),
    Expense.aggregate<{ n: number }>([{ $match: match }, total]),
    Payroll.aggregate<{ n: number }>([{ $match: { status: "Paid", ...match } }, { $group: { _id: null, n: { $sum: { $add: ["$base", "$commission"] } } } }]),
  ]);
  const received = round2((other[0]?.n ?? 0) + (sales[0]?.n ?? 0) + manual);
  const spent = round2((expenses[0]?.n ?? 0) + (salaries[0]?.n ?? 0));
  return { received, spent, profit: round2(received - spent) };
}

/** Received, spent and profit for the last `count` months, newest first. */
export async function recentMonths(today: string, count = 6): Promise<{ month: string; received: number; spent: number; profit: number }[]> {
  const months = Array.from({ length: count }, (_, i) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 7));
  const date = { $gte: `${months[count - 1]}-01`, $lte: `${months[0]}-31` };
  const by = (amount: unknown) => ({ $group: { _id: { $substr: ["$date", 0, 7] }, n: { $sum: amount } } });
  type Sum = { _id: string; n: number };
  const [other, sales, manual, expenses, salaries] = await Promise.all([
    Revenue.aggregate<Sum>([{ $match: { date } }, by("$amount")] as never),
    Payment.aggregate<Sum>([{ $match: { status: "confirmed", date } }, by("$amount")] as never),
    manualCollections(date),
    Expense.aggregate<Sum>([{ $match: { date } }, by("$amount")] as never),
    Payroll.aggregate<Sum>([{ $match: { status: "Paid", date } }, by({ $add: ["$base", "$commission"] })] as never),
  ]);
  const add = (lists: Sum[][], month: string) => round2(lists.flat().filter((r) => r._id === month).reduce((s, r) => s + r.n, 0));
  return months.map((month) => {
    const received = add([other, sales, manual], month);
    const spent = add([expenses, salaries], month);
    return { month, received, spent, profit: round2(received - spent) };
  });
}
