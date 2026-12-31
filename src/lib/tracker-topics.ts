import "server-only";
import { ContentItem } from "@/models/content-track";
import { MarketingPlan } from "@/models/marketing-plan";

/** The topics of the Content Tracker rows given to this login. `inside` gets the post's own date, the scheduled date and when the row was added. */
export async function trackerTopics(username: string, inside: (postDate: string, scheduled: string, added: number) => boolean): Promise<string[]> {
  const tracked = await ContentItem.find({ assignee: username }).select("planId slot scheduleDate createdAt").limit(3000).lean();
  const plans = tracked.length ? await MarketingPlan.find({ _id: { $in: [...new Set(tracked.map((t) => t.planId))] } }).select("months.posts.date months.posts.topic").lean() : [];
  const postOf = new Map(plans.map((p) => [String(p._id), p.months]));
  const topics: string[] = [];
  for (const row of tracked) {
    const [mi, pi] = row.slot.split("-").map(Number);
    const post = postOf.get(row.planId)?.[mi ?? -1]?.posts?.[pi ?? -1];
    if (post && inside(post.date ?? "", row.scheduleDate ?? "", row.createdAt ? new Date(row.createdAt).getTime() : 0)) topics.push(post.topic ?? "Content post");
  }
  return topics;
}
