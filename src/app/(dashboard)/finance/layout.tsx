import { PageHeader } from "@/components/ui/card";
import { SubNav } from "@/components/ui/subnav";
import { requireAction } from "@/lib/auth";
import { can } from "@/lib/permissions";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  // The Super Admin sees all of Finance; an HR login sees Payroll only.
  const user = await requireAction("payroll.manage");
  const all = can(user.role, "finance.view");
  const tabs = all ? [{ href: "/finance/payroll", label: "Payroll" }, { href: "/finance/expenses", label: "Expenses" }, { href: "/finance/revenue", label: "Revenue" }] : [{ href: "/finance/payroll", label: "Payroll" }, { href: "/finance/expenses", label: "Expenses" }];
  return (
    <>
      <PageHeader title={all ? "Finance" : "Payroll & expenses"} subtitle={all ? "Payroll, expenses and revenue." : "Salary payments and the expenses you add."} />
      <SubNav tabs={tabs} />
      {children}
    </>
  );
}
