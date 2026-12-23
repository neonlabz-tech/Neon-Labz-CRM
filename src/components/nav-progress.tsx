"use client";

import { useEffect, useState } from "react";

const here = () => `${window.location.pathname}${window.location.search}`;

/**
 * A thin bar at the top of the screen from the moment a link is clicked until the next page arrives, so a slow page never looks like a dead click.
 * It reads the address from the browser itself (not from Next's navigation hooks) so it can never get in the way of the page's own loading.
 */
export function NavProgress() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let watch: ReturnType<typeof setInterval> | undefined;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearInterval(watch);
      clearTimeout(giveUp);
      setActive(false);
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || `${url.pathname}${url.search}` === here()) return;
      const from = here();
      clearInterval(watch);
      clearTimeout(giveUp);
      setActive(true);
      // Done when the address changes; a click that leads nowhere never leaves the bar stuck.
      watch = setInterval(() => { if (here() !== from) stop(); }, 100);
      giveUp = setTimeout(stop, 10000);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearInterval(watch);
      clearTimeout(giveUp);
    };
  }, []);

  if (!active) return null;
  return (
    <div role="progressbar" aria-label="Loading" className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 overflow-hidden bg-brand-100">
      <div className="nav-progress h-full w-1/3 rounded-full bg-brand-600" />
    </div>
  );
}
