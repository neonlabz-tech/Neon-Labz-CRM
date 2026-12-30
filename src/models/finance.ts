import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { PAY_STATUSES } from "@/lib/finance";

const payroll = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    /** The month the commission was earned in, which may differ from the pay month. Older records have none and use the pay month. */
    commissionMonth: { type: String, default: "", match: /^(\d{4}-\d{2})?$/ },
    date: { type: String, required: true, index: true },
    base: { type: Number, required: true, min: 0 },
    commission: { type: Number, required: true, min: 0 },
    status: { type: String, enum: PAY_STATUSES, default: "Non-paid", index: true },
  },
  { timestamps: true }
);
payroll.index({ employee: 1, month: 1 }, { unique: true });

// In development the model can outlive a change to its fields; drop the old one so the new field is saved.
if (mongoose.models.Expense && !mongoose.models.Expense.schema.path("addedBy")) mongoose.deleteModel("Expense");

const expense = new mongoose.Schema(
  {
    /** The login that added it (the Super Admin or an HR login). Older records have none. */
    addedBy: { type: String, default: "", index: true },
    date: { type: String, required: true, index: true },
    category: { type: String, required: true, index: true },
    description: { type: String, default: "", trim: true },
    amount: { type: Number, required: true, min: 0.01 },
  },
  { timestamps: true }
);

const category = new mongoose.Schema({ name: { type: String, required: true, trim: true } }, { timestamps: true });
category.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

if (mongoose.models.Revenue && !mongoose.models.Revenue.schema.path("category")) mongoose.deleteModel("Revenue");

const revenue = new mongoose.Schema(
  {
    /** The sales login the money is credited to; blank for other revenue. */
    salesPerson: { type: String, default: "" },
    /** Older records have none and show as "Other income". */
    category: { type: String, default: "" },
    date: { type: String, required: true, index: true },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
  },
  { timestamps: true }
);

export type PayrollDoc = InferSchemaType<typeof payroll>;
export type ExpenseDoc = InferSchemaType<typeof expense>;
export type CategoryDoc = InferSchemaType<typeof category>;
export type RevenueDoc = InferSchemaType<typeof revenue>;
export const Payroll: Model<PayrollDoc> = (mongoose.models.Payroll as Model<PayrollDoc>) || mongoose.model<PayrollDoc>("Payroll", payroll);
export const Expense: Model<ExpenseDoc> = (mongoose.models.Expense as Model<ExpenseDoc>) || mongoose.model<ExpenseDoc>("Expense", expense);
export const ExpenseCategory: Model<CategoryDoc> = (mongoose.models.ExpenseCategory as Model<CategoryDoc>) || mongoose.model<CategoryDoc>("ExpenseCategory", category);
export const IncomeCategory: Model<CategoryDoc> = (mongoose.models.IncomeCategory as Model<CategoryDoc>) || mongoose.model<CategoryDoc>("IncomeCategory", category.clone());
export const Revenue: Model<RevenueDoc> = (mongoose.models.Revenue as Model<RevenueDoc>) || mongoose.model<RevenueDoc>("Revenue", revenue);
