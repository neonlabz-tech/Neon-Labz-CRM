import { redirect } from "next/navigation";
import { Suspense } from "react";
import { NoticeLink } from "@/components/notice-row";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AdminDashboard } from "@/components/dashboard/admin";
import { EmployeeDashboard } from "@/components/dashboard/employee";
import { HrOverview } from "@/components/dashboard/hr";
import { MarketingDashboard } from "@/components/dashboard/marketing";
import { PmDashboard } from "@/components/dashboard/pm";
import { SalesDashboard } from "@/components/dashboard/sales";
import type { SearchParams } from "@/lib/pagination";
import { formatDateTime } from "@/lib/utils";
import { markNoticesReadAction } from "@/server/notice-actions";
import { Notice } from "@/models/notice";
import { StartDay } from "@/components/start-day";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { withNames } from "@/lib/notice-names";
import { kindOf, UNREAD_ROW, withTitle } from "@/components/notice-style";

export const metadata = { title: "Dashboard" };

async function Notices({ username }: { username: string }) {
  await connectDb();
  const items = await withNames(await Notice.find({ to: username, read: false }).sort({ createdAt: -1 }).limit(10).lean());
  if (items.length === 0) return null;
  return (
    <Card className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">New for you</h2>
        <form action={markNoticesReadAction}><Button type="submit" size="sm" variant="ghost">Mark all as read</Button></form>
      </div>
      <ul className="space-y-2 text-sm">
        {items.map((n) => {
          const { Icon, tint } = kindOf(n.text);
          const text = withTitle(n.text);
          return (
            <li key={String(n._id)} className={`flex items-start gap-3 rounded-xl px-3 py-2.5 ${UNREAD_ROW}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${tint}`}><Icon className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1 pt-0.5 leading-snug">
                {n.link ? <NoticeLink id={String(n._id)} link={n.link}>{text}</NoticeLink> : <span className="font-medium">{text}</span>}
                <span className="mt-0.5 block text-xs text-muted">{formatDateTime(n.createdAt)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const sp = await searchParams;
  // Only the Super Admin, Sales and HR logins have a dashboard; everyone else starts on Productivity.
  if (!user.hr && (user.role === "employee" || user.role === "pm" || user.role === "marketing")) redirect("/productivity");
  const name = user.fullName || user.username;
  const board = {
    superadmin: <AdminDashboard username={user.username} sp={sp} />,
    pm: <PmDashboard username={user.username} sp={sp} />,
    marketing: <MarketingDashboard username={user.username} sp={sp} />,
    sales: <SalesDashboard username={user.username} sp={sp} />,
    // An HR login (HR_001) sees the HR overview first, then the normal employee dashboard.
    employee: user.hr ? <><HrOverview /><EmployeeDashboard username={user.username} name={name} sp={sp} /></> : <EmployeeDashboard username={user.username} name={name} sp={sp} />,
  }[user.role];
  return (
    <>
      {/* Start/End my day is on the Productivity page for everyone but sales, who have no Productivity page. */}
      {user.role === "sales" && <Suspense fallback={null}><StartDay username={user.username} /></Suspense>}
      {board}
      {/* The Project Manager and employees read these on the Notifications page, so the card is not repeated on their dashboard. */}
      {user.role !== "pm" && user.role !== "employee" && <Notices username={user.username} />}
    </>
  );
}
