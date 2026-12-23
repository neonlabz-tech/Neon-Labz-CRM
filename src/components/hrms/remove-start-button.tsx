"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { removePersonalStartAction } from "@/server/score-actions";
import { idle } from "@/types";

/** A small round X on a reset chip: this person counts from the company start again. */
export function RemoveStartButton({ username, name }: { username: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Remove the reset for ${name}`}
      onClick={() => start(async () => {
        const data = new FormData();
        data.set("username", username);
        await removePersonalStartAction(idle, data);
        router.refresh();
      })}
      className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-white hover:text-danger disabled:opacity-50"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
