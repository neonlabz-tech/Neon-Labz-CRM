"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { CLIENT_PAYMENT, DEFAULT_CATEGORIES, INCOME_CATEGORIES } from "@/lib/finance";
import { done, fail, invalid } from "@/lib/form";
import { commissionEarned, commissionPaid } from "@/lib/my-sales";
import { can } from "@/lib/permissions";
import { isId } from "@/lib/project-access";
import { categorySchema, expenseSchema, payrollSchema, revenueSchema } from "@/schemas/finance";
import { Expense, ExpenseCategory, IncomeCategory, Payroll, Revenue } from "@/models/finance";
import { Employee } from "@/models/hrms";
import { User } from "@/models/user";
import type { ActionState } from "@/types";

const field = (name: string, message: string): ActionState => ({ ok: false, message, errors: { [name]: message } });

export async function savePayrollAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("payroll.manage");
  const parsed = payrollSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = parsed.data;
  const month = data.date.slice(0, 7);
  await connectDb();
  if (!isId(data.employee) || !(await Employee.exists({ _id: data.employee }))) return field("employee", "Choose an employee.");
  if (await Payroll.exists({ employee: data.employee, month, ...(id && isId(id) ? { _id: { $ne: id } } : {}) })) {
    return field("date", "This employee already has a payroll record for that month. Edit that one instead.");
  }
  if (id) {
    const result = isId(id) ? await Payroll.updateOne({ _id: id }, { ...data, month, commissionMonth: data.commissionMonth || month }) : { matchedCount: 0 };
    if (!result.matchedCount) return fail("That payment was not found.");
  } else {
    await Payroll.create({ ...data, month, commissionMonth: data.commissionMonth || month });
  }
  await writeAudit(admin.username, id ? "finance.payroll.updated" : "finance.payroll.created", { month });
  revalidatePath("/finance", "layout");
  redirect("/finance/payroll");
}

export async function saveExpenseAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("expenses.manage");
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = parsed.data;
  await connectDb();
  const custom = (await ExpenseCategory.find().select("name").lean()).map((c) => c.name);
  if (![...DEFAULT_CATEGORIES, ...custom].includes(data.category)) return field("category", "Choose a category.");
  if (id) {
    // An HR login can only change the expenses they added themselves.
    const result = isId(id) ? await Expense.updateOne({ _id: id, ...(can(admin.role, "finance.view") ? {} : { addedBy: admin.username }) }, data) : { matchedCount: 0 };
    if (!result.matchedCount) return fail("That expense was not found.");
  } else {
    await Expense.create({ ...data, addedBy: admin.username });
  }
  await writeAudit(admin.username, id ? "finance.expense.updated" : "finance.expense.created", { category: data.category });
  revalidatePath("/finance", "layout");
  redirect("/finance/expenses");
}

export async function deleteExpenseAction(id: string): Promise<ActionState> {
  const admin = await requireAction("expenses.manage");
  await connectDb();
  const result = isId(id) ? await Expense.deleteOne({ _id: id, ...(can(admin.role, "finance.view") ? {} : { addedBy: admin.username }) }) : { deletedCount: 0 };
  if (!result.deletedCount) return fail("That expense was not found.");
  await writeAudit(admin.username, "finance.expense.deleted", { id });
  revalidatePath("/finance", "layout");
  return done("Expense deleted.");
}

export async function addCategoryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("finance.view");
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const name = parsed.data.name;
  await connectDb();
  const taken = [...DEFAULT_CATEGORIES, "Salary", ...(await ExpenseCategory.find().select("name").lean()).map((c) => c.name)];
  if (taken.some((c) => c.toLowerCase() === name.toLowerCase())) return field("name", "This category already exists.");
  await ExpenseCategory.create({ name });
  await writeAudit(admin.username, "finance.category.created", { name });
  revalidatePath("/finance", "layout");
  redirect("/finance/expenses");
}

export async function addIncomeCategoryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("finance.view");
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const name = parsed.data.name;
  await connectDb();
  const taken = [...INCOME_CATEGORIES, CLIENT_PAYMENT, ...(await IncomeCategory.find().select("name").lean()).map((c) => c.name)];
  if (taken.some((c) => c.toLowerCase() === name.toLowerCase())) return field("name", "This category already exists.");
  await IncomeCategory.create({ name });
  await writeAudit(admin.username, "finance.income-category.created", { name });
  revalidatePath("/finance", "layout");
  redirect("/finance/revenue");
}

export async function saveRevenueAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("finance.view");
  const parsed = revenueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = parsed.data;
  await connectDb();
  const custom = (await IncomeCategory.find().select("name").lean()).map((c) => c.name);
  if (![...INCOME_CATEGORIES, ...custom].includes(data.category)) return field("category", "Choose a category.");
  if (data.salesPerson && !(await User.exists({ username: data.salesPerson, role: "sales" }))) return field("salesPerson", "Choose a sales person from the list.");
  if (id) {
    const result = isId(id) ? await Revenue.updateOne({ _id: id }, data) : { matchedCount: 0 };
    if (!result.matchedCount) return fail("That revenue record was not found.");
  } else {
    await Revenue.create(data);
  }
  await writeAudit(admin.username, id ? "finance.revenue.updated" : "finance.revenue.created", { amount: data.amount });
  revalidatePath("/finance", "layout");
  redirect("/finance/revenue");
}

export async function deleteRevenueAction(id: string): Promise<ActionState> {
  const admin = await requireAction("finance.view");
  await connectDb();
  const result = isId(id) ? await Revenue.deleteOne({ _id: id }) : { deletedCount: 0 };
  if (!result.deletedCount) return fail("That revenue record was not found.");
  await writeAudit(admin.username, "finance.revenue.deleted", { id });
  revalidatePath("/finance", "layout");
  return done("Revenue deleted.");
}

/** What a salesperson has earned in a month and what payroll already paid, so the payroll form can fill in the balance still due. */
export async function earnedCommissionAction(username: string, month: string): Promise<{ applies: boolean; earned: number; paid: number; due: number; rate: number; sales: number }> {
  await requireAction("payroll.manage");
  const login = String(username ?? "").toUpperCase();
  if (!/^(SD|SH)_\d{3}$/.test(login) || !/^\d{4}-\d{2}$/.test(String(month ?? ""))) return { applies: false, earned: 0, paid: 0, due: 0, rate: 0, sales: 0 };
  await connectDb();
  const got = (await commissionEarned([login], month)).get(login);
  const earned = got?.earned ?? 0;
  const { paid } = await commissionPaid(login, String(month));
  return { applies: true, earned, paid, due: Math.max(0, Math.round((earned - paid) * 100) / 100), rate: got?.rate ?? 0, sales: got?.sales ?? 0 };
}
