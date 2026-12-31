import { PageHeader } from "@/components/ui/card";
import { SubNav } from "@/components/ui/subnav";
import { requireAction } from "@/lib/auth";
import { can } from "@/lib/permissions";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  // The Super Admin sees all of Finance; an HR login sees Payroll only.
  const user = await requireAction("payroll.manage");
  const all = can(user.role, "finance.view");
  const tabs = all ? [{ href: "/finance", label: "Overview" }, { href: "/finance/clients", label: "Clients" }, { href: "/finance/installments", label: "Installments" }, { href: "/finance/revenue", label: "Income" }, { href: "/finance/expenses", label: "Expenses" }, { href: "/finance/payroll", label: "Salaries" }] : [{ href: "/finance/payroll", label: "Salaries" }, { href: "/finance/expenses", label: "Expenses" }];
  return (
    <>
      <PageHeader title={all ? "Finance" : "Salaries & expenses"} subtitle={all ? "Money in, money out and who still has to pay." : "Salary payments and the expenses you add."} />
      <SubNav tabs={tabs} />
      {children}
    </>
  );
}
