"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** The bot visits on the hour, from 10 AM (the first hour of a 9 AM start is done) to 5 PM, Sri Lanka time, while the CRM is open. */
const FROM_HOUR = 10;
const TO_HOUR = 17;
const HOLD_MS = 7000;
const BOT_W = 84;
const BOT_H = 105;

/** A different energy word and message for every hour, so nobody sees the same one twice in a day. */
const CHEERS = [
  { word: "Power up!", text: "Great start, {name}! Keep that energy flowing and enjoy the ride." },
  { word: "Unstoppable!", text: "You are rolling now, {name}. Nothing can slow you down." },
  { word: "Midday hero!", text: "Refuel, smile, and keep crushing it, {name}. Your team is lucky to have you." },
  { word: "Fresh energy!", text: "New hour, new spark, {name}. Take a deep breath and go again." },
  { word: "Laser focus!", text: "Eyes on the goal, {name}. Small wins add up to big results." },
  { word: "Boom! Nailed it!", text: "Brilliant work, {name}. Keep the momentum alive." },
  { word: "Final stretch!", text: "Almost there, {name}. Finish strong, you've got this!" },
  { word: "Champion!", text: "Day complete, {name}! Proud of your effort today. Great job!" },
];

/** The 2 PM visit: lunch is over, so the bot is glad and invites the person to the day's goal. */
const LUNCH_HOUR = 14;
const LUNCH = { word: "Lunch done!", text: "Now I'm happy you took your lunch, {name}. Hmm... let's touch the goal together!" };

/** Surprise visits at random times: the bot tells the person to rest their eyes and drink some water. */
const BREAKS = [
  { word: "Hey, drink water!", text: "Hey buddy {name}, take a drink! You have been on the screen a lot. Come on, man!" },
  { word: "Hey, drink water!", text: "{name}, grab your bottle and drink some water. Your eyes need a short rest from the screen too." },
  { word: "Hey, drink water!", text: "Come on {name}, stand up, stretch and drink some water. The work will wait one minute." },
  { word: "Hey, drink water!", text: "Look at something far away for 20 seconds, {name}, then drink some water. Back to it, champ!" },
];
/** A break visit comes every 40 to 80 minutes, at a random moment, from 9 AM to 6 PM Sri Lanka time. */
const BREAK_MIN_MS = 40 * 60 * 1000;
const BREAK_MAX_MS = 80 * 60 * 1000;

/** Hour (0-23), minute and second on the Colombo clock. */
function colomboClock(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "Asia/Colombo" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hour: get("hour"), minute: get("minute"), second: get("second") };
}

type Card = { time: string; word: string; text: string; name: string; label?: string };

function cardFor(hour: number, name: string, pick?: number): Card {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const index = pick ?? Math.min(Math.max(hour - FROM_HOUR, 0), CHEERS.length - 1);
  // The 2 PM visit is the after-lunch one.
  const cheer = pick === undefined && hour === LUNCH_HOUR ? LUNCH : (CHEERS[index] ?? CHEERS[0]!);
  return { time: `${h12}:00 ${hour < 12 ? "AM" : "PM"}`, word: cheer.word, text: cheer.text, name };
}

function breakCard(name: string): Card {
  const pick = BREAKS[Math.floor(Math.random() * BREAKS.length)] ?? BREAKS[0]!;
  return { time: "", label: "Quick break", word: pick.word, text: pick.text, name };
}

const MUTE_KEY = "neon_bot_muted";
function isMuted() {
  try { return window.localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}

/** The bot's sounds are made in the browser (no audio files). They stay quiet until the person has clicked the page once, as browsers require. */
let audioCtx: AudioContext | null = null;
/** Called from a click, key press or touch: browsers only allow sound after one of those on the page. */
function unlockAudio(): Promise<void> {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return Promise.resolve();
    audioCtx ??= new Ctx();
    if (audioCtx.state === "suspended") return audioCtx.resume().catch(() => undefined);
  } catch {
    // No sound is fine.
  }
  return Promise.resolve();
}
function tone(from: number, to: number, delay: number, length: number, type: OscillatorType, volume: number) {
  if (isMuted()) return;
  try {
    // Not unlocked yet (no click on this page): stay silent instead of queueing sounds that would burst out later.
    if (!audioCtx || audioCtx.state !== "running") return;
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + length + 0.05);
  } catch {
    // No sound is fine.
  }
}
const sound = {
  hop: () => tone(260, 720, 0, 0.18, "sine", 0.12),
  land: () => tone(200, 80, 0, 0.12, "triangle", 0.14),
  // A short happy arpeggio when the bot lands in the corner.
  chime: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.002, i * 0.11, 0.28, "triangle", 0.1)),
  bye: () => [784, 659, 523].forEach((f, i) => tone(f, f * 0.99, i * 0.1, 0.2, "sine", 0.08)),
};

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * "Volt", the CRM's own bot. Every hour on the hour it hops in from the right edge, bounces around the screen with a speech bubble
 * that carries the hour's energy message, lands bottom-right for a few seconds, then hops away. It only runs while the page is
 * open, never plays when the page loads, is skipped in a background tab, and is skipped when the person asked for reduced motion.
 * Click the bot to send it away.
 */
export function HourlyCheer({ name }: { name: string }) {
  // The timer below lives for the whole page visit, so it reads the name through a ref instead of restarting.
  const nameRef = useRef(name);
  useEffect(() => { nameRef.current = name; }, [name]);
  const [card, setCard] = useState<Card | null>(null);
  const botRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLSpanElement>(null);
  const [, setTick] = useState(0);
  const [muted, setMuted] = useState(() => typeof window !== "undefined" && isMuted());

  // The hourly timer.
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      const { minute, second } = colomboClock();
      timer = window.setTimeout(fire, ((60 - minute) * 60 - second) * 1000 + 500);
    };
    const fire = () => {
      const { hour, minute } = colomboClock();
      // A timer that fired early (sleeping laptop, throttled tab) is only re-aimed, never shown at the wrong time.
      if (minute > 1) return schedule();
      if (hour >= FROM_HOUR && hour <= TO_HOUR && document.visibilityState === "visible" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setCard((now) => now ?? cardFor(hour, nameRef.current));
      }
      schedule();
    };
    schedule();
    const unlock = () => void unlockAudio().then(() => setTick((t) => t + 1));
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchstart", unlock, { passive: true });
    // Opening any page with ?cheer=test shows a visit once, at any time, so it can be previewed. ?cheer=test&n=3 picks the 4th message.
    let preview: number | undefined;
    const params = new URLSearchParams(window.location.search);
    if (params.get("cheer") === "test") {
      const n = params.get("n");
      const pick = n === null ? Math.floor(Math.random() * CHEERS.length) : Math.min(Math.max(Number(n) || 0, 0), CHEERS.length - 1);
      preview = window.setTimeout(() => setCard(cardFor(colomboClock().hour, nameRef.current, pick)), 400);
    }
    // The random drink-water visits.
    let breakTimer: number | undefined;
    const scheduleBreak = () => {
      breakTimer = window.setTimeout(() => {
        const { hour } = colomboClock();
        if (hour >= 9 && hour < 18 && document.visibilityState === "visible" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          setCard((now) => now ?? breakCard(nameRef.current));
        }
        scheduleBreak();
      }, BREAK_MIN_MS + Math.random() * (BREAK_MAX_MS - BREAK_MIN_MS));
    };
    scheduleBreak();
    // ?cheer=drink on any page shows one drink-water visit now, so it can be previewed.
    if (params.get("cheer") === "drink") preview = window.setTimeout(() => setCard(breakCard(nameRef.current)), 400);
    const testBreak = () => { void unlockAudio().then(() => setCard((now) => now ?? breakCard(nameRef.current))); };
    window.addEventListener("neon-bot-drink", testBreak);
    // For testing after a click: window.dispatchEvent(new Event("neon-bot-test")) in the browser console plays one visit with sound.
    const test = () => { void unlockAudio().then(() => setCard((now) => now ?? cardFor(colomboClock().hour, nameRef.current, Math.floor(Math.random() * CHEERS.length)))); };
    window.addEventListener("neon-bot-test", test);
    return () => {
      window.removeEventListener("neon-bot-test", test);
      window.removeEventListener("neon-bot-drink", testBreak);
      if (breakTimer) window.clearTimeout(breakTimer);
      if (timer) window.clearTimeout(timer);
      if (preview) window.clearTimeout(preview);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, []);

  // One visit: hop across the screen, land bottom-right, wait, hop away.
  useEffect(() => {
    const el = botRef.current;
    const body = bodyRef.current;
    if (!card || !el || !body) return;
    let dead = false;
    const running: Animation[] = [];
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const bubbleW = Math.min(250, vw - 24);
    const minX = Math.max(12, bubbleW / 2 - BOT_W / 2 + 8);
    const maxX = Math.max(minX, vw - BOT_W - 16);
    const maxY = Math.max(190, vh - BOT_H - 20);
    const minY = Math.min(190, maxY);
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    // The bubble follows the bot but never leaves the screen; its pointer keeps aiming at the bot.
    let frame = 0;
    const place = () => {
      const bubble = bubbleRef.current;
      const tail = tailRef.current;
      if (bubble && tail) {
        const rect = el.getBoundingClientRect();
        const center = rect.left + BOT_W / 2;
        const left = Math.min(Math.max(center - bubbleW / 2, 12), vw - bubbleW - 12);
        bubble.style.left = `${left - rect.left}px`;
        tail.style.left = `${Math.min(Math.max(center - left, 18), bubbleW - 18) - 6}px`;
      }
      frame = requestAnimationFrame(place);
    };
    place();
    let at = { x: vw + 30, y: maxY };
    el.style.transform = `translate(${at.x}px, ${at.y}px)`;

    const hop = async (to: { x: number; y: number }, ms = 850, height = 140) => {
      sound.hop();
      const landing = window.setTimeout(() => { if (!dead) sound.land(); }, ms * 0.93);
      const top = Math.max(150, Math.min(at.y, to.y) - height);
      const tilt = to.x >= at.x ? 9 : -9;
      const fly = el.animate(
        [
          { transform: `translate(${at.x}px, ${at.y}px) rotate(0deg)`, easing: "cubic-bezier(.2,.7,.4,1)" },
          { transform: `translate(${(at.x + to.x) / 2}px, ${top}px) rotate(${tilt}deg)`, offset: 0.5, easing: "cubic-bezier(.6,0,.8,.4)" },
          { transform: `translate(${to.x}px, ${to.y}px) rotate(0deg)` },
        ],
        { duration: ms, fill: "forwards" },
      );
      // Crouch, stretch in the air, squash on landing.
      const squash = body.animate(
        [
          { transform: "scale(1.12, 0.88)", offset: 0 },
          { transform: "scale(0.92, 1.12)", offset: 0.25 },
          { transform: "scale(0.95, 1.08)", offset: 0.5 },
          { transform: "scale(0.92, 1.12)", offset: 0.75 },
          { transform: "scale(1.2, 0.8)", offset: 0.95 },
          { transform: "scale(1, 1)", offset: 1 },
        ],
        { duration: ms, fill: "none" },
      );
      running.push(fly, squash);
      try { await fly.finished; } finally { window.clearTimeout(landing); }
      at = to;
    };

    (async () => {
      try {
        await sleep(150);
        for (let i = 0; i < 4; i++) await hop({ x: rand(minX, maxX), y: rand(minY, maxY) }, 800 + Math.random() * 200);
        await hop({ x: maxX, y: maxY }, 900);
        sound.chime();
        await sleep(HOLD_MS);
        if (!dead) { sound.bye(); await hop({ x: vw + 40, y: maxY }, 900, 80); }
      } catch {
        // The visit was cancelled (bot clicked or page left).
      }
      if (!dead) setCard(null);
    })();

    return () => { dead = true; cancelAnimationFrame(frame); running.forEach((a) => a.cancel()); };
  }, [card]);

  if (!card) return null;
  const bubbleWidth = "min(250px, calc(100vw - 24px))";
  return (
    <div className="pointer-events-none fixed left-0 top-0 z-[60]" aria-live="polite">
      <style>{`
        @keyframes nlbBlink { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
        @keyframes nlbWave { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-28deg); } }
        @keyframes nlbGlow { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
        @keyframes nlbPop { 0% { transform: scale(.6); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        .nlb-eye { transform-box: fill-box; transform-origin: center; animation: nlbBlink 3s infinite; }
        .nlb-arm { transform-box: fill-box; transform-origin: 20% 80%; animation: nlbWave .5s ease-in-out infinite; }
        .nlb-glow { animation: nlbGlow 1s ease-in-out infinite; }
      `}</style>
      <div ref={botRef} className="absolute left-0 top-0" style={{ width: BOT_W, height: BOT_H }}>
        <div
          ref={bubbleRef}
          role="status"
          className="pointer-events-auto absolute bottom-full mb-2 rounded-2xl bg-white p-3 text-ink "
          style={{ width: bubbleWidth, transformOrigin: "50% 100%", animation: "nlbPop .35s ease-out both", boxShadow: "0 18px 50px rgba(0,0,0,0.45), 0 6px 18px rgba(0,0,0,0.3)" }}
        >
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              try { window.localStorage.setItem(MUTE_KEY, next ? "1" : "0"); } catch { /* not saved */ }
              if (!next) void unlockAudio().then(() => { sound.chime(); setTick((t) => t + 1); });
            }}
            className="absolute right-2 top-2 rounded-lg p-1 text-muted hover:bg-brand-50 hover:text-brand-700"
            aria-label={muted ? "Turn the bot's sound on" : "Mute the bot"}
            title={muted ? "Sound off" : "Sound on"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <p className="pr-7 text-[11px] font-bold uppercase tracking-wider text-muted">{card.label ?? `${card.time} · hour complete`}</p>
          <p className="mt-0.5 bg-gradient-to-r from-brand-700 to-fuchsia-500 bg-clip-text text-lg font-extrabold leading-tight text-transparent">{card.word}</p>
          <p className="mt-1 text-sm font-medium leading-snug">
            {card.text.split("{name}").map((part, i, all) => (
              <span key={i}>{part}{i < all.length - 1 && <strong className="rounded-md bg-brand-50 px-1 py-0.5 font-extrabold text-brand-700">{card.name}</strong>}</span>
            ))}
          </p>
          <span ref={tailRef} aria-hidden className="absolute -bottom-1.5 h-3 w-3 rotate-45 bg-white" />
        </div>
        <div ref={bodyRef} className="pointer-events-auto cursor-pointer" style={{ transformOrigin: "50% 100%" }} onClick={() => setCard(null)} title="Click to dismiss">
          <svg viewBox="0 0 84 105" width={BOT_W} height={BOT_H} role="img" aria-label="Volt the CRM bot">
            <defs>
              <linearGradient id="nlbHead" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#d9cffb" /></linearGradient>
              <linearGradient id="nlbBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset="1" stopColor="#5b21b6" /></linearGradient>
              <radialGradient id="nlbEye" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#ffffff" /><stop offset="0.45" stopColor="#67e8f9" /><stop offset="1" stopColor="#22d3ee" /></radialGradient>
            </defs>
            {/* shadow-less hover flame */}
            <ellipse className="nlb-glow" cx="42" cy="100" rx="12" ry="4" fill="#f0abfc" />
            {/* antenna */}
            <line x1="42" y1="16" x2="42" y2="6" stroke="#c4b5fd" strokeWidth="2.4" strokeLinecap="round" />
            <circle className="nlb-glow" cx="42" cy="5" r="4.2" fill="#f472b6" />
            {/* arms */}
            <ellipse cx="17" cy="72" rx="6" ry="9" fill="#7c3aed" transform="rotate(14 17 72)" />
            <g className="nlb-arm"><ellipse cx="67" cy="70" rx="6" ry="9" fill="#7c3aed" transform="rotate(-18 67 70)" /><circle cx="70" cy="62" r="4.4" fill="#f5d0fe" /></g>
            {/* body */}
            <rect x="24" y="62" width="36" height="30" rx="16" fill="url(#nlbBody)" />
            <circle className="nlb-glow" cx="42" cy="76" r="5.6" fill="#f0abfc" />
            <circle cx="42" cy="76" r="2.6" fill="#ffffff" />
            {/* feet */}
            <ellipse cx="33" cy="93" rx="8" ry="4.6" fill="#4c1d95" />
            <ellipse cx="51" cy="93" rx="8" ry="4.6" fill="#4c1d95" />
            {/* head */}
            <circle cx="9" cy="38" r="6.4" fill="#e879f9" />
            <circle cx="75" cy="38" r="6.4" fill="#e879f9" />
            <rect x="10" y="16" width="64" height="46" rx="23" fill="url(#nlbHead)" stroke="#c4b5fd" strokeWidth="1.5" />
            <rect x="17" y="25" width="50" height="26" rx="13" fill="#1e1038" />
            <circle className="nlb-eye" cx="32" cy="37" r="6" fill="url(#nlbEye)" />
            <circle className="nlb-eye" cx="52" cy="37" r="6" fill="url(#nlbEye)" />
            <path d="M36 45.5 Q42 50 48 45.5" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" fill="none" />
          </svg>
        </div>
      </div>
    </div>
  );
}
