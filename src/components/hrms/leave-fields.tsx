"use client";

import { useState } from "react";
import { Field, SelectField } from "@/components/ui/field";
import { LEAVE_TYPES } from "@/lib/hrms";

/** The leave type and the hours it covers. For a Non-approved Leave the hours are for the record; it still covers the whole day when late and early are counted. */
export function LeaveFields({ type, fromTime, toTime }: { type: string; fromTime: string; toTime: string }) {
  const [chosen, setChosen] = useState(type);
  return (
    <>
      <SelectField label="Leave type" required name="type" value={chosen} onChange={(e) => setChosen(e.target.value)}>{LEAVE_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectField>
      <Field label="Leave from (time)" name="fromTime" type="time" defaultValue={fromTime} />
      <Field label="Leave to (time)" name="toTime" type="time" defaultValue={toTime} />
      <p className="text-xs text-muted sm:col-span-2">The hours the leave covers, for example 09:00 to 17:00 for a full day.</p>
    </>
  );
}
