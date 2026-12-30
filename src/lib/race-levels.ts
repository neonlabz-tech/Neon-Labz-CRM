export type Level = { name: string; need: number };

export const MIN_LEVELS = 5;
export const MAX_LEVELS = 12;

/** The levels until the Super Admin changes them. */
export const DEFAULT_LEVELS: Level[] = [
  { name: "Starter", need: 1 },
  { name: "Contributor", need: 10 },
  { name: "Team Player", need: 30 },
  { name: "Achiever", need: 60 },
  { name: "Pro", need: 100 },
  { name: "Expert", need: 160 },
  { name: "Star", need: 240 },
  { name: "Promotion Review", need: 350 },
];

/** What one finished piece of work adds to the race. */
export const RACE_WORTH = { task: 1, company: 2, client: 5 } as const;

export const PROJECTS_AWARD = 5;
export const CLIENTS_AWARD = 5;
export const COMPANY_AWARD = 3;
