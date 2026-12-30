import { TASK_TYPES, typeOfTask } from "@/lib/task-type";

/** A kind of work and the words in a task title that say it is that kind. The first type from the top that matches wins. */
export type WorkType = { name: string; words: string };

export const MAX_WORK_TYPES = 18;
export const OTHER_WORK = "Others";

/** Until the Super Admin changes them on the dashboard. "ai video" means both words are in the title, in any order. */
export const DEFAULT_WORK_PEOPLE = ["EMP_001"];
export const DEFAULT_WORK_TYPES: WorkType[] = [
  { name: "Logo designs", words: "logo" },
  { name: "AI video edits", words: "ai video, ai reel, ai short" },
  { name: "Video edits (shorts & long)", words: "video, reel, short" },
  { name: "Event posters", words: "event" },
  { name: "Advertisement posters", words: "advertisement, advert, advertising, ad" },
  { name: "Poster designs", words: "poster, flyer, banner" },
];

/** A type of the Marketing head's own list. `id` is set for the types the CRM knows by itself (see TASK_TYPES); a type the Super Admin added has none. */
export type MarketingType = WorkType & { id: string };
export const DEFAULT_MARKETING_TYPES: MarketingType[] = TASK_TYPES.filter(([id]) => id !== "other").map(([id, name]) => ({ id, name, words: "" }));

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (title: string, word: string) => new RegExp(`(^|[^a-z0-9])${escape(word)}(s|es)?($|[^a-z0-9])`, "i").test(title);

/** Whether one of the phrases (separated by commas) is in the title, with all its words in any order. */
const says = (title: string, words: string) => words.split(",").map((w) => w.trim()).filter(Boolean).some((phrase) => phrase.split(/\s+/).every((word) => has(title, word)));

/** How a type picked on the task form is stored on the task. */
export const PICKED = "work:";
export const PICKED_MARKETING = "mkt:";
/** The value a marketing type has on a task and in the chart. */
export const marketingKey = (type: MarketingType) => type.id || `${PICKED_MARKETING}${type.name}`;

/** The type of a task: the one picked on the task form, or else the first whose words are in the title. A type without words uses its own name. */
export function workTypeOf({ title, taskType }: { title: string; taskType?: string | null }, types: WorkType[]): string {
  const picked = taskType?.startsWith(PICKED) ? types.find((type) => type.name === taskType.slice(PICKED.length)) : undefined;
  if (picked) return picked.name;
  return types.find((type) => says(title, type.words || type.name))?.name ?? OTHER_WORK;
}

/**
 * The type of a marketing task, as a marketingKey or "other": the one picked on the form, else the first whose own words are in the title
 * (a type the Super Admin added uses its name when it has none), else what the CRM reads from the title. It only decides the bar, never the score.
 */
export function marketingTypeOf(task: { title: string; taskType?: string | null }, types: MarketingType[]): string {
  const picked = task.taskType && task.taskType !== "other" ? types.find((type) => marketingKey(type) === task.taskType) : undefined;
  const found = picked ?? types.find((type) => says(task.title, type.words || (type.id ? "" : type.name))) ?? types.find((type) => type.id && type.id === typeOfTask(task));
  return found ? marketingKey(found) : "other";
}
