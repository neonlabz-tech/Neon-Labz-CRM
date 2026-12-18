"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps a list current: a manager may mark a task Done while this page is open, and nothing else tells the page.
 * It reloads the page's data when the tab is shown again and every `seconds` while the tab is visible,
 * but never while the person is typing, so a search box or a form is not disturbed.
 */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const typing = () => {
      const tag = document.activeElement?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const go = () => { if (document.visibilityState === "visible" && !typing()) router.refresh(); };
    const timer = setInterval(go, seconds * 1000);
    const onShow = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [router, seconds]);
  return null;
}
