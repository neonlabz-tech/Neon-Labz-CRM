import { cache, Suspense } from "react";
import { unstable_cache } from "next/cache";
import { connectDb } from "@/lib/db";
import { User } from "@/models/user";
import { ScoreChipMenu } from "@/components/score-chip-menu";
import { companyStandings, lateTasksOf, LEAVE_PENALTY, OVERDUE_PENALTY, PODIUM_MIN_DONE, STANDINGS_DAYS } from "@/lib/productivity";

/** The people who work to a score. The Super Admin sees everyone's on the Productivity page instead. */
const ROLES = ["employee", "sales", "pm", "marketing"] as const;

/** The sidebar and the top bar both show the chip; the standings are read once per request and shared. */
const standingsOnce = cache(() => companyStandings());

/** "2nd of 12": everyone with an active login who works to a score, not only the people who have a score yet. Kept for a few minutes. */
const everyoneCount = unstable_cache(
  async () => { await connectDb(); return User.countDocuments({ active: true, role: { $in: [...ROLES] } }); },
  ["score-people-count"],
  { revalidate: 300 }
);

async function Loaded({ username, role }: { username: string; role: string }) {
  const [all, people] = await Promise.all([standingsOnce(), everyoneCount()]);
  const of = Math.max(people, all.length);
  const me = all.find((r) => r.username === username);
  if (!me) {
    // Nothing counted yet (no task given, or no Sales target): still show the chip, with 0 and no place.
    const team = role === "sales" ? "sales" : role === "marketing" ? "marketing" : "software";
    return <ScoreChipMenu d={{ score: 0, rank: 0, of, team, assigned: 0, left: 0, overdueDays: 0, overduePenalty: OVERDUE_PENALTY, converted: 0, leave: 0, nonApproved: 0, bonus: 0, thirdScore: all.find((r) => r.rank === 3)?.score ?? null, done: 0, podiumMin: PODIUM_MIN_DONE, days: STANDINGS_DAYS, penalty: LEAVE_PENALTY, unranked: true }} />;
  }
  const third = all.find((r) => r.rank === 3)?.score ?? null;
  // Only when there are overdue days: which tasks they come from (the same days the score counted).
  const lateTasks = me.overdueDays > 0 ? await lateTasksOf(username) : [];
  return <ScoreChipMenu d={{ score: me.score, rank: me.rank, of, team: me.team, assigned: me.assigned, left: me.left, overdueDays: me.overdueDays, overduePenalty: OVERDUE_PENALTY, converted: me.converted, leave: me.leave, nonApproved: me.nonApproved, bonus: me.bonus, thirdScore: third, done: me.done, podiumMin: PODIUM_MIN_DONE, days: STANDINGS_DAYS, penalty: LEAVE_PENALTY, lateTasks }} />;
}

/** Beside the bell. Streams in after the page, so working it out never holds the page back. Shown only to the people who have a score. */
export function ScoreChip({ username, role }: { username: string; role: string }) {
  if (!(ROLES as readonly string[]).includes(role)) return null;
  return (
    <Suspense fallback={<span aria-busy="true" className="inline-flex h-9 shrink-0 animate-pulse items-center gap-1 whitespace-nowrap rounded-2xl border border-[#8b5cf6] bg-[#faf7ff] px-3 text-sm font-bold text-[#2e1065]">Rank</span>}>
      <Loaded username={username} role={role} />
    </Suspense>
  );
}
