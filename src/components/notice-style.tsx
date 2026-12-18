import { Bell, CircleCheck, Clock, ShieldCheck, Trophy, UserPlus, Wallet } from "lucide-react";

/** The look of a notification, picked from what its text says. Used by the bell, the Notifications page and the dashboard card. */
const KINDS = [
  { rx: /assigned you/i, label: "Assigned", Icon: UserPlus, tint: "bg-indigo-100 text-indigo-700" },
  { rx: /as done|completed|finished/i, label: "Done", Icon: CircleCheck, tint: "bg-emerald-100 text-emerald-700" },
  { rx: /company task|took/i, label: "Company task", Icon: Trophy, tint: "bg-amber-100 text-amber-700" },
  { rx: /payment|paid|invoice/i, label: "Payment", Icon: Wallet, tint: "bg-sky-100 text-sky-700" },
  { rx: /approv|reject|cancel/i, label: "Approval", Icon: ShieldCheck, tint: "bg-violet-100 text-violet-700" },
  { rx: /leave|late|overdue|due/i, label: "Due or late", Icon: Clock, tint: "bg-rose-100 text-rose-700" },
] as const;
export const kindOf = (text: string) => KINDS.find((k) => k.rx.test(text)) ?? { label: "Update", Icon: Bell, tint: "bg-brand-100 text-brand-700" };

/** The title in “quotes” is picked out, so the eye finds what the notification is about. */
export const withTitle = (text: string) => text.split(/(“[^”]*”)/).map((part, i) => (part.startsWith("“") ? <span key={i} className="rounded-md bg-white/70 px-1.5 py-0.5 font-semibold text-ink shadow-[0_0_0_1px_rgba(245,158,11,0.35)]">{part}</span> : part));

/** An unread notification: a soft yellow background with an amber bar on the left. */
export const UNREAD_ROW = "bg-[#fff2c4] shadow-[inset_4px_0_0_#f59e0b] hover:bg-[#ffe9a6]";
