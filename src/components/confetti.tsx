/** A short burst of falling confetti over the whole screen (about 2.5 seconds), with an optional message that pops in over it. Nothing is clickable on it, and it removes itself. */
const COLORS = ["#22c55e", "#2563eb", "#d946ef", "#06b6d4", "#ef4444", "#7c3aed", "#facc15"];
const SHOW_MS = 2600;
const FADE_MS = 500;
const PIECES = 170;

export function celebrate(message?: string): (() => void) | undefined {
  if (typeof document === "undefined" || document.getElementById("confetti-canvas")) return undefined;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
  const canvas = document.createElement("canvas");
  canvas.id = "confetti-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999";
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) { canvas.remove(); return undefined; }
  ctx.scale(ratio, ratio);

  // Each piece starts above the screen at a random moment in the first second, then drifts down, sways and spins.
  const pieces = Array.from({ length: PIECES }, () => ({
    x: Math.random() * width,
    y: -20 - Math.random() * height * 0.35,
    w: 7 + Math.random() * 7,
    h: 4 + Math.random() * 5,
    speed: 220 + Math.random() * 260,
    sway: 20 + Math.random() * 40,
    phase: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 12,
    angle: Math.random() * Math.PI * 2,
    delay: Math.random() * 700,
    color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
  }));

  let banner: HTMLDivElement | null = null;
  if (message) {
    banner = document.createElement("div");
    banner.textContent = message;
    banner.style.cssText = "position:fixed;top:18%;left:50%;transform:translateX(-50%);z-index:10000;max-width:90vw;padding:14px 24px;border-radius:16px;text-align:center;font-weight:800;font-size:1.25rem;color:#fff;background:linear-gradient(90deg,#7c2cf0,#c711fc);box-shadow:0 12px 36px rgba(124,44,240,.45);pointer-events:none";
    document.body.appendChild(banner);
    banner.animate(
      [
        { opacity: 0, transform: "translateX(-50%) scale(0.8)" },
        { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.12 },
        { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.8 },
        { opacity: 0, transform: "translateX(-50%) scale(1)" },
      ],
      { duration: SHOW_MS, fill: "forwards" },
    );
  }
  const clear = () => { canvas.remove(); banner?.remove(); };

  const start = performance.now();
  let frame = 0;
  const draw = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, width, height);
    const fade = t > SHOW_MS - FADE_MS ? Math.max(0, (SHOW_MS - t) / FADE_MS) : 1;
    for (const p of pieces) {
      const s = Math.max(0, t - p.delay) / 1000;
      if (s === 0) continue;
      const x = p.x + Math.sin(p.phase + s * 3) * p.sway;
      const y = p.y + s * p.speed;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(x, y);
      ctx.rotate(p.angle + s * p.spin);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (t < SHOW_MS) frame = requestAnimationFrame(draw);
    else clear();
  };
  frame = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(frame); clear(); };
}
