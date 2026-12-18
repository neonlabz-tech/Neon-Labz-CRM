/** What kind of device a sign-in came from, read from the browser's own description (User-Agent). */
export type DeviceInfo = { kind: "phone" | "tablet" | "computer" | "unknown"; os: string; browser: string };

/**
 * A browser says "phone", "tablet" or "computer", plus its system and name. It cannot say laptop or desktop PC:
 * both look the same to a website, so they are shown as "Computer".
 */
export function parseDevice(ua: string): DeviceInfo {
  if (!ua) return { kind: "unknown", os: "", browser: "" };
  const tablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const phone = /iPhone|iPod|Windows Phone|Mobi/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua));
  const kind: DeviceInfo["kind"] = tablet ? "tablet" : phone ? "phone" : /Windows|Macintosh|X11|Linux|CrOS/i.test(ua) ? "computer" : "unknown";
  const os = /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : /Macintosh|Mac OS X/i.test(ua) ? "macOS" : /CrOS/i.test(ua) ? "ChromeOS" : /Linux|X11/i.test(ua) ? "Linux" : "";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return { kind, os, browser };
}

export const KIND_LABEL: Record<DeviceInfo["kind"], string> = { phone: "Phone", tablet: "Tablet", computer: "Computer", unknown: "Unknown device" };
