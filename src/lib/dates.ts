export function todayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** A date is allowed when it is not before today, unless it is the date already saved on the record. */
export function dateIsAllowed(value: string, existing = ""): boolean {
  const day = value.slice(0, 10);
  if (!day) return true;
  const kept = existing.slice(0, 10);
  if (kept && day === kept) return true;
  return day >= todayISO();
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from today to the given date: 2 means in two days, 0 today, -1 yesterday. */
export function daysUntil(iso: string): number {
  return Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${todayISO()}T12:00:00Z`)) / 86_400_000);
}

/** Hours as the person reads them: 0.5 → "30 min", 1.5 → "1 h 30 min", 3 → "3 h". */
export function hoursLabel(hours: number): string {
  const total = Math.round((hours || 0) * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min";
}

/** Reads "3", "1.5" (hours), "45m", "90 min", "1h 30m" or "1:30" into hours. NaN when it is not a time. */
export function parseDuration(text: string): number {
  const v = text.trim().toLowerCase();
  let m = /^(\d+(?:\.\d+)?)$/.exec(v);
  if (m) return Number(m[1]);
  m = /^(\d+):(\d{1,2})$/.exec(v);
  if (m) return Number(m[1]) + Number(m[2]) / 60;
  m = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/.exec(v);
  if (m && (m[1] || m[2])) return Number(m[1] ?? 0) + Number(m[2] ?? 0) / 60;
  return NaN;
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
