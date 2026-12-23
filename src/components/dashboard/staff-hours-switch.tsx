"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { setStaffHoursAction } from "@/server/user-actions";

/** The Super Admin's switch for the staff sign-in hours: on = staff sign in on working days from 8:00 AM and are signed out at 5:30 PM. */
export function StaffHoursSwitch({ on }: { on: boolean }) {
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-sm">
      <div>
        <p className="text-sm font-semibold">Staff sign-in hours</p>
        <p className="text-xs text-muted">
          {value ? "On: staff sign in on working days from 8:00 AM and are signed out at 5:30 PM. No sign-in on Saturday and Sunday." : "Off: staff can sign in at any time. The Super Admin is never limited."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label="Staff sign-in hours"
        disabled={pending}
        onClick={() => {
          const next = !value;
          setValue(next);
          start(async () => {
            const result = await setStaffHoursAction(next);
            toast(result.ok, result.message);
            if (!result.ok) setValue(!next);
          });
        }}
        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60 ${value ? "bg-emerald-500" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${value ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
