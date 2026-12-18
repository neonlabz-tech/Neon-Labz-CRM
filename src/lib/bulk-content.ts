import { csvCell } from "./csv";

/** The template for content plans: one row is one post. Rows with the same client and plan title make one plan. */
export const CONTENT_COLUMNS = ["client_code", "plan_title", "date", "time", "topic", "type", "status"] as const;

export const CONTENT_HELP = [
  "client_code: the client's code as in Client info (it looks like CLI001). The client's exact name also works.",
  "plan_title: the name of the plan. Rows with the same client_code and plan_title go into the same plan. If that plan already exists, the posts are added to it.",
  "date: the post date as YYYY-MM-DD (DD-MM-YYYY also works). Posts are put under their month automatically.",
  "time: optional, for example 10:00 AM.",
  "topic: what the post is about (required).",
  "type: Poster or Reel (empty = Poster).",
  "status: Pending or Completed (empty = Pending).",
];

/** `sample` is a real client's code, so the example rows show what to write. */
export function contentTemplate(sample = "Client code or name"): string {
  const rows = [
    [...CONTENT_COLUMNS],
    [sample, "Example plan (delete these example rows)", "2030-01-05", "10:00 AM", "New year offer", "Poster", "Pending"],
    [sample, "Example plan (delete these example rows)", "2030-01-12", "6:00 PM", "Behind the scenes", "Reel", "Pending"],
  ];
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** The date itself when it exists on the calendar (2030-02-31 does not). */
const real = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null; };

/** Accepts YYYY-MM-DD, DD-MM-YYYY and DD/MM/YYYY and Excel's day numbers. Returns null when it is not a date. */
export function toIsoDay(value: string): string | null {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return real(v);
  if (/^\d{5}(\.0+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86_400_000).toISOString().slice(0, 10);
  const m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return real(iso);
}
