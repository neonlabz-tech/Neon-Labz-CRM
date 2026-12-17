import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { companyStandings, STANDINGS_DAYS } from "@/lib/productivity";
import { User } from "@/models/user";

export const metadata = { title: "Team scores" };

/** For a team lead: how each person on the software team is doing over the last 30 days. Read only; it shows the same scores as the Productivity ranking. */
export default async function TeamScoresPage() {
  await requireAction("teamlead.view");
  const team = (await companyStandings()).filter((row) => row.team === "software");
  await connectDb();
  const names = new Map((await User.find({ username: { $in: team.map((row) => row.username) } }).select("username fullName").lean()).map((u) => [u.username, u.fullName || ""]));
  return (
    <>
      <PageHeader title="Team scores" subtitle={`How the software team is doing over the last ${STANDINGS_DAYS} days.`} />
      {team.length === 0 ? (
        <EmptyState title="No scores yet" text="Scores show once tasks are given to the team." />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="border-collapse [&_td]:border [&_th]:border [&_td]:border-[#d9d2ee] [&_th]:border-[#d9d2ee] w-full min-w-[34rem] text-left text-sm">
            <thead className="bg-brand-50 text-xs uppercase text-muted">
              <tr><th className="px-4 py-3">Rank</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Tasks given</th><th className="px-4 py-3">Tasks left</th><th className="px-4 py-3">Late days</th></tr>
            </thead>
            <tbody>
              {team.map((row) => (
                <tr key={row.username} className="border-t border-line">
                  <td className="px-4 py-3 font-bold">{row.rank ?? "–"}</td>
                  <td className="px-4 py-3"><span className="font-semibold">{names.get(row.username) || row.username}</span> <span className="text-muted">{row.username}</span></td>
                  <td className="px-4 py-3 font-bold tabular-nums">{row.score ?? "–"}</td>
                  <td className="px-4 py-3 tabular-nums">{row.assigned}</td>
                  <td className="px-4 py-3 tabular-nums">{row.left}</td>
                  <td className="px-4 py-3 tabular-nums">{row.overdueDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
