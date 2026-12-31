import { z } from "zod";
import { ISO_DATE } from "@/lib/dates";
import { MAX_LEVELS, MIN_LEVELS } from "@/lib/race-levels";

const NEED = "Enter a whole number of 1 or more.";

/** Empty rows are left out before this runs; `row` says which line of the form a level came from. */
export const raceSchema = z
  .object({
    start: z.string().regex(ISO_DATE, "Choose a date.").or(z.literal("")),
    levels: z
      .array(z.object({ row: z.number(), name: z.string().trim().min(1, "Enter a name.").max(24, "Keep the name under 24 letters."), need: z.coerce.number({ error: NEED }).int(NEED).min(1, NEED).max(100_000, NEED) }))
      .min(MIN_LEVELS, `Keep at least ${MIN_LEVELS} levels.`)
      .max(MAX_LEVELS),
  })
  .superRefine((v, ctx) => {
    v.levels.forEach((level, i) => {
      const before = v.levels[i - 1];
      if (before && level.need <= before.need) ctx.addIssue({ code: "custom", path: [`need${level.row}`], message: `Must be more than ${before.need}.` });
    });
  });
