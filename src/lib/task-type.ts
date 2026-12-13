/**
 * The kind of work a marketing task is, worked out from its title (there is no type field on a task).
 * The first rule in RULES that matches wins, so "Blog SEO modification" counts as SEO. Change the words here to change how tasks are grouped.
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
  ["other", "Other"],
] as const satisfies readonly (readonly [string, string])[];

export type TaskType = (typeof TASK_TYPES)[number][0];

const RULES: [TaskType, RegExp][] = [
  ["seo", /\bseo\b/i],
  ["ads", /\b(ads?|campaigns?|boost(ed|ing)?|sponsored)\b/i],
  ["blog", /\bblogs?\b/i],
  ["research", /(competitor|trend|research|benchmark|hashtag)/i],
  ["reports", /(report|analytics|insight|metrics?|traffic|performance)/i],
  ["meetings", /\b(meetings?|calls?|discussion|client visit)\b/i],
  ["captions", /(caption|schedul|content|publish|post\b|posting|stor(y|ies))/i],
  // Design and video cards made by other teams, which the marketer moves along (poster, video, carousel, upload ...).
  ["team", /(design|poster|video|carousel|reel|topic|upload|template|logo|banner|thumbnail)/i],
];

export function taskTypeOf(title: string): TaskType {
  return RULES.find(([, pattern]) => pattern.test(title))?.[0] ?? "other";
}
