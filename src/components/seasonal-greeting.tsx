"use client";

import { useEffect } from "react";

type Season = { kind: "christmas" | "newyear" };

/** Christmas time runs from 13 December to 25 December, New Year from 26 December to 1 January. Nothing shows on any other day. */
function seasonFor(date: Date): Season | null {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11 && day >= 13 && day <= 25) return { kind: "christmas" };
  if ((month === 11 && day >= 26) || (month === 0 && day === 1)) return { kind: "newyear" };
  return null;
}

const SNOW = { count: 130, ms: 7000 };
const NEW_YEAR = { count: 220, ms: 5000 };
const GOLD = ["#f59e0b", "#fbbf24", "#7c2cf0", "#d946ef", "#2563eb", "#22c55e", "#ef4444"];

/** One small six-armed snowflake, drawn once and reused for every flake. */
function flakeSprite(): HTMLCanvasElement {
  const size = 64;
  const c = size / 2;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext("2d");
  if (!g) return sprite;
  g.translate(c, c);
  g.lineCap = "round";
  const arms = (width: number, color: string) => {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.moveTo(0, 0);
      g.lineTo(0, -27);
      for (const [at, len] of [[10, 9], [18, 7]] as const) {
        g.moveTo(0, -at);
        g.lineTo(-len * 0.75, -at - len * 0.75);
        g.moveTo(0, -at);
        g.lineTo(len * 0.75, -at - len * 0.75);
      }
      g.restore();
    }
    g.stroke();
  };
  arms(8, "#9ec5ff");
  arms(4.5, "#eaf6ff");
  return sprite;
}

/** A small Santa cap, drawn once. */
function capSprite(): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = 56;
  sprite.height = 56;
  const g = sprite.getContext("2d");
  if (!g) return sprite;
  g.fillStyle = "#dc2626";
  g.beginPath();
  g.moveTo(8, 38);
  g.bezierCurveTo(12, 14, 26, 6, 42, 9);
  g.bezierCurveTo(36, 18, 38, 30, 48, 38);
  g.closePath();
  g.fill();
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#cfd8e6";
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(4, 35, 48, 12, 6);
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(43, 9, 6, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  return sprite;
}

/** Falling snow (Christmas) or confetti (New Year) over the whole screen, with no text. Nothing on it can be clicked, and it removes itself. */
function play({ kind }: Season): (() => void) | undefined {
  if (document.getElementById("season-canvas")) return undefined;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
  const ms = kind === "christmas" ? SNOW.ms : NEW_YEAR.ms;
  const count = kind === "christmas" ? SNOW.count : NEW_YEAR.count;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = window.innerWidth;
  const height = window.innerHeight;
  const canvas = document.createElement("canvas");
  canvas.id = "season-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998";
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) { canvas.remove(); return undefined; }
  ctx.scale(ratio, ratio);

  const flake = kind === "christmas" ? flakeSprite() : null;
  const cap = kind === "christmas" ? capSprite() : null;
  const caps = 6; // six Santa caps fall among the snow
  const pieces = Array.from({ length: count }, (_, i) => ({
    cap: i < caps,
    x: Math.random() * width,
    y: -20 - Math.random() * height * 0.3,
    size: kind === "christmas" ? 2 + Math.random() * 3.5 : 6 + Math.random() * 7,
    speed: kind === "christmas" ? 45 + Math.random() * 70 : 220 + Math.random() * 260,
    sway: 15 + Math.random() * 35,
    phase: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 12,
    angle: Math.random() * Math.PI * 2,
    delay: Math.random() * (kind === "christmas" ? 2500 : 800),
    color: GOLD[Math.floor(Math.random() * GOLD.length)]!,
  }));

  const start = performance.now();
  let frame = 0;
  const clear = () => canvas.remove();
  const draw = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, width, height);
    const fade = t > ms - 600 ? Math.max(0, (ms - t) / 600) : 1;
    for (const p of pieces) {
      const s = Math.max(0, t - p.delay) / 1000;
      if (s === 0) continue;
      const x = p.x + Math.sin(p.phase + s * 2) * p.sway;
      const y = p.y + s * p.speed;
      ctx.globalAlpha = fade;
      if (kind === "christmas") {
        // Small light-blue snowflakes, a little see-through, turning slowly as they fall.
        const w = p.cap ? 30 : p.size * 3.4;
        ctx.save();
        ctx.translate(x, y);
        // A cap rocks side to side as it falls; a flake turns slowly.
        ctx.rotate(p.cap ? Math.sin(s * 1.6 + p.phase) * 0.45 : p.angle + s * p.spin * 0.12);
        ctx.globalAlpha = p.cap ? fade : fade * 0.8;
        ctx.drawImage(p.cap ? cap! : flake!, -w / 2, -w / 2, w, w);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle + s * p.spin);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    if (t < ms) frame = requestAnimationFrame(draw);
    else clear();
  };
  frame = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(frame); clear(); };
}

/** In the festive weeks, every time someone signs in: snow at Christmas, confetti at New Year. */
export function SeasonalGreeting() {
  useEffect(() => {
    // The sign-in leaves a short note (a cookie). It is used up once the effect has played, so a reload does not repeat it.
    const welcome = document.cookie.split("; ").some((c) => c === "neon_welcome=1");
    if (!welcome) return;
    const season = seasonFor(new Date());
    const used = () => { document.cookie = "neon_welcome=; Max-Age=0; path=/"; };
    if (!season) { used(); return; }
    const stop = play(season);
    const mark = setTimeout(used, 3000);
    return () => { stop?.(); clearTimeout(mark); };
  }, []);
  return null;
}
