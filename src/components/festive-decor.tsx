"use client";

import { useSyncExternalStore } from "react";

/** Festive decoration runs from 13 December to 1 January. Christmas ends on the 25th. */
function phase(): "christmas" | "newyear" | null {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  if (month === 11 && day >= 13 && day <= 25) return "christmas";
  if ((month === 11 && day >= 26) || (month === 0 && day === 1)) return "newyear";
  return null;
}

const subscribe = () => () => {};
/** Always null on the server and during hydration, so the first paint matches. */
function usePhase() {
  return useSyncExternalStore(subscribe, phase, () => null);
}

/** Every animation plays for about 8 seconds, then everything stays still. */

const CSS = `
@keyframes nl-swing{0%,100%{transform:rotate(-14deg)}50%{transform:rotate(-2deg)}}
@keyframes nl-spark{0%,100%{opacity:1;transform:scale(1) rotate(0)}50%{opacity:.3;transform:scale(.6) rotate(25deg)}}
@media (prefers-reduced-motion:reduce){.nl-anim{animation:none!important}}
`;

/** A small Santa hat on the logo while it is Christmas, and a few sparkles on it for the New Year days. */
export function LogoDecor({ compact, small = false }: { compact: boolean; small?: boolean }) {
  const season = usePhase();
  if (!season) return null;
  const box = "h-4 w-5";
  // On the white phone header the white brim would vanish, so the cap gets a thin black outline there.
  const edge = small ? { stroke: "#111", strokeWidth: 1.6, strokeLinejoin: "round" as const } : {};
  const pos = small ? "left-0 top-[-9px]" : compact ? "left-1/2 -ml-3 top-[-5px]" : "left-[9px] top-[-6px]";
  if (season === "newyear") {
    return (
      <span aria-hidden className={`pointer-events-none absolute ${pos} h-5 w-6`}>
        <style>{CSS}</style>
        {[["2px", "6px", "0s"], ["12px", "0px", ".4s"], ["20px", "9px", ".8s"]].map(([l, t, d]) => (
          <svg key={l} viewBox="0 0 10 10" className="nl-anim absolute h-2.5 w-2.5" style={{ left: l, top: t, animation: `nl-spark 1.6s ease-in-out ${d} 5` }}>
            <path d="M5 0 6.2 3.8 10 5 6.2 6.2 5 10 3.8 6.2 0 5 3.8 3.8Z" fill="#fbbf24" />
          </svg>
        ))}
      </span>
    );
  }
  return (
    <span aria-hidden className={`pointer-events-none absolute ${pos} ${box}`}>
      <style>{CSS}</style>
      <svg viewBox="0 0 28 24" className={`nl-anim ${box} origin-bottom-left`} style={{ animation: "nl-swing 2.7s ease-in-out 3", transform: "rotate(-14deg)" }}>
        <path d="M3 19C6 7 13 3 21 4c-2 4-1 9 3 15Z" fill="#dc2626" {...edge} />
        <rect x="1.5" y="17.5" width="24" height="5" rx="2.5" fill="#fff" {...edge} />
        <circle cx="22" cy="4" r="3" fill="#fff" {...edge} />
      </svg>
    </span>
  );
}
