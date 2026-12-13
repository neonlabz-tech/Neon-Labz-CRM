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
import { ATTENDANCE_ROLES } from "@/lib/attendance";
import { connectDb } from "@/lib/db";

export const metadata = { title: "Dashboard" };

async function Notices({ username }: { username: string }) {
  await connectDb();
  const items = await Notice.find({ to: username, read: false }).sort({ createdAt: -1 }).limit(10).lean();
  if (items.length === 0) return null;
  return (
    <Card className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">New for you</h2>
        <form action={markNoticesReadAction}><Button type="submit" size="sm" variant="ghost">Mark all as read</Button></form>
      </div>
      <ul className="divide-y divide-line text-sm">
        {items.map((n) => (
          <li key={String(n._id)} className="py-2.5">
            {n.link ? <NoticeLink id={String(n._id)} link={n.link}>{n.text}</NoticeLink> : n.text}
            <span className="ml-2 text-xs text-muted">{formatDateTime(n.createdAt)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const sp = await searchParams;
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
      {(ATTENDANCE_ROLES as readonly string[]).includes(user.role) && <Suspense fallback={null}><StartDay username={user.username} /></Suspense>}
      {board}
      {/* The Project Manager and employees read these on the Notifications page, so the card is not repeated on their dashboard. */}
      {user.role !== "pm" && user.role !== "employee" && <Notices username={user.username} />}
    </>
  );
}
