/**
 * The kind of work a marketing task is, worked out from its title (there is no type field on a task).
 * The first rule in RULES that matches wins, so "Blog SEO modification" counts as SEO. A title that matches nothing is counted under Others. Change the words here to change how tasks are grouped.
 */
export const TASK_TYPES = [
  ["captions", "Captions & content scheduling"],
  ["seo", "SEO writing"],
  ["ads", "Ads campaigns"],
  ["blog", "Blog writing"],
  ["research", "Competitor & trend research"],
  ["reports", "Analytics & reporting"],
  ["meetings", "Client meetings"],
  ["team", "Team task updates"],
  ["email", "Email marketing"],
  ["social", "Social media & Accounts setups"],
  ["other", "Others"],
] as const satisfies readonly (readonly [string, string])[];

export type TaskType = (typeof TASK_TYPES)[number][0];

/**
 * How much a task of each type is worth in a Marketing person's score: a bigger kind of work counts for more.
 * A score is the weight of the tasks finished divided by the weight of the tasks given. Software and Sales tasks always count 1.
 * (Team task updates of the Marketing head are not his tasks at all, see isTeamUpdate; for everyone else on the team they count 1.)
 */
export const TYPE_POINTS: Record<TaskType, number> = {
  ads: 3,
  blog: 3,
  reports: 3,
  seo: 2,
  research: 2,
  email: 2,
  meetings: 2,
  social: 2,
  captions: 1,
  team: 1,
  other: 1,
};

const RULES: [TaskType, RegExp][] = [
  // Setting up a business account, page or profile, and social media work: one type.
  ["social", /(account\s*(set ?up|creation|opening)|set ?up\s.*accounts?|(create|open|new)\s.*(account|page|profile)|(page|profile|business (suite|manager))\s*(set ?up|creation))/i],
  ["seo", /(\bseo\b|product (title|description)|meta (title|description)|keywords?\b|alt text|listing)/i],
  ["email", /(e-?mail|newsletter|mailchimp|mailer|\bedm\b|drip)/i],
  ["ads", /\b(ads?|campaigns?|boost(ed|ing)?|sponsored)\b/i],
  ["blog", /\bblogs?\b/i],
  ["research", /(competitor|trend|research|benchmark|hashtag)/i],
  ["reports", /(report|analytics|insight|metrics?|traffic|performance)/i],
  ["meetings", /\b(meetings?|calls?|discussion|client visit)\b/i],
  ["social", /(social[ -]?media|\bsocials?\b)/i],
  ["captions", /(caption|schedul|content|publish|post\b|posting|stor(y|ies))/i],
  // Review cards (customer reviews and the like) are counted under Others, even when they name a platform or look like a design card.
  ["other", /\breviews?\b/i],
  // Work on a named platform that is not a caption or a scheduled post.
  ["social", /(facebook|instagram|tiktok|linkedin|twitter|whatsapp|youtube|pinterest)/i],
  // Design and video cards made by other teams, which the marketer moves along (poster, video, carousel, upload ...).
  ["team", /(design|poster|video|carousel|reel|topic|upload|template|logo|banner|thumbnail)/i],
];

/** The type a title belongs to; work that fits none of them is "other". */
/** The type to count a task under: the one picked on the task form, or else the one its title says. */
export function typeOfTask(task: { title: string; taskType?: string | null }): TaskType {
  const picked = TASK_TYPES.find(([id]) => id === task.taskType)?.[0];
  // "Others" is the catch-all, so a title that clearly says what it is still gets its own type.
  if (picked && picked !== "other") return picked;
  const said = taskTypeOf(task.title);
  // A type the Super Admin added was picked for it, so it is the person's own work and not a card moved along for others.
  return said === "team" && task.taskType?.startsWith("mkt:") ? "other" : said;
}

function taskTypeOf(title: string): TaskType {
  return RULES.find(([, pattern]) => pattern.test(title))?.[0] ?? "other";
}
