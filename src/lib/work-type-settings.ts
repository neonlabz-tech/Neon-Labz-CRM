import "server-only";
import { cache } from "react";
import { connectDb } from "@/lib/db";
import { DEFAULT_MARKETING_TYPES, DEFAULT_WORK_PEOPLE, DEFAULT_WORK_TYPES, type MarketingType, type WorkType } from "@/lib/work-types";
import { WorkTypeSetting } from "@/models/work-type-setting";

/** Whose tasks are shown by type, their types, and the Marketing head's types. */
export const workTypeSettings = cache(async (): Promise<{ people: string[]; types: WorkType[]; marketing: MarketingType[] }> => {
  await connectDb();
  const saved = await WorkTypeSetting.findOne({ key: "work-types" }).select("people types marketing").lean();
  return {
    // Each list is saved on its own, so one that was never saved still has its first values.
    people: saved?.types.length ? saved.people : DEFAULT_WORK_PEOPLE,
    types: saved?.types.length ? saved.types.map((t) => ({ name: t.name, words: t.words ?? "" })) : DEFAULT_WORK_TYPES,
    marketing: saved?.marketing?.length ? saved.marketing.map((t) => ({ id: t.id ?? "", name: t.name, words: t.words ?? "" })) : DEFAULT_MARKETING_TYPES,
  };
});
