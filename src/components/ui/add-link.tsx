"use client";

import { Loader2 } from "lucide-react";
import Link, { useLinkStatus } from "next/link";

function Label({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <>{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{children}</>;
}

/** The purple "Add ..." button that opens a form page. It shows a spinner the moment it is clicked while the page loads. */
export function AddLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white">
      <Label>{children}</Label>
    </Link>
  );
}
