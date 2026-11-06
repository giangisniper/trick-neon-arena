import { FACTIONS, HERO } from "@/config/site";
import DownloadButton from "./DownloadButton";

/** Lightweight hero: pure CSS/SVG atmosphere, no WebGL and no image downloads. */
export default function Hero() {
  return (
    <section id="top" className="relative isolate flex min-h-[100svh] items-center overflow-hidden pt-20">
      {/* atmosphere */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_72%_25%,rgba(155,92,255,0.35),transparent_55%),radial-gradient(ellipse_at_15%_80%,rgba(255,47,184,0.22),transparent_50%),radial-gradient(ellipse_at_90%_90%,rgba(25,211,255,0.18),transparent_45%),linear-gradient(#070716,#04040a)]" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-[linear-gradient(transparent_0,rgba(4,4,10,0.9)_100%),repeating-linear-gradient(90deg,rgba(25,211,255,0.08)_0_1px,transparent_1px_64px),repeating-linear-gradient(0deg,rgba(255,47,184,0.07)_0_1px,transparent_1px_48px)] [mask-image:linear-gradient(transparent,black_70%)]" />
      <Skyline />

      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-neon-cyan sm:text-sm">{HERO.eyebrow}</p>
        <h1 className="mt-5 max-w-3xl text-[2.6rem] font-black uppercase leading-[0.95] tracking-tight [text-shadow:0_0_40px_rgba(155,92,255,0.55)] sm:text-7xl lg:text-8xl">
          {HERO.headline}
        </h1>
        <p className="mt-6 max-w-xl text-lg text-white/75 sm:text-xl">{HERO.support}</p>
        <div className="mt-9 flex flex-col gap-3 sm:flex-row">
          <DownloadButton>{HERO.primaryCta}</DownloadButton>
          <a
            href="#arena"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/25 px-6 py-3 text-sm font-bold uppercase tracking-widest transition hover:border-neon-cyan hover:text-neon-cyan"
          >
            {HERO.secondaryCta}
          </a>
        </div>
        <ul className="mt-10 flex flex-wrap gap-2" aria-label="Factions (provisional labels)">
          {FACTIONS.map((f) => (
            <li
              key={f.id}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.25em] ${
                f.accent === "cyan"
                  ? "border-neon-cyan/50 text-neon-cyan"
                  : f.accent === "magenta"
                    ? "border-neon-magenta/50 text-neon-magenta"
                    : "border-royal-gold/50 text-royal-gold"
              }`}
            >
              {f.label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Distant skyline with the tower silhouette on the right. Decorative only. */
function Skyline() {
  const blocks = [
    [0, 80, 40], [44, 120, 30], [78, 60, 50], [132, 150, 34], [170, 90, 44], [218, 130, 36], [258, 70, 56],
    [320, 160, 30], [354, 100, 46], [404, 140, 38], [446, 80, 52], [502, 170, 32], [538, 110, 42], [584, 90, 50],
    [640, 150, 36], [680, 120, 44], [728, 180, 30], [762, 100, 48],
  ];
  return (
    <svg
      aria-hidden
      viewBox="0 0 800 300"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-x-0 bottom-0 -z-10 h-[55%] w-full opacity-45 md:opacity-80"
    >
      <defs>
        <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1040" />
          <stop offset="1" stopColor="#05050e" />
        </linearGradient>
      </defs>
      {blocks.map(([x, h, w], i) => (
        <rect key={i} x={x} y={300 - h} width={w} height={h} fill="url(#sk)" />
      ))}
      {/* the tower */}
      <g transform="translate(-140 0)">
        <path d="M600 300 L612 40 L628 40 L640 300 Z" fill="#0c0a22" stroke="#9b5cff" strokeOpacity="0.6" />
        {[70, 110, 150, 190, 230].map((y, i) => (
          <line key={y} x1="608" x2="632" y1={y} y2={y} stroke={["#19d3ff", "#ff2fb8", "#9b5cff", "#19d3ff", "#ff2fb8"][i]} strokeWidth="2" />
        ))}
        <path d="M596 40 L644 40 L638 28 L602 28 Z" fill="#14102e" stroke="#f5b942" strokeOpacity="0.9" />
        <circle className="beacon" cx="620" cy="22" r="3" fill="#f5b942" />
      </g>
    </svg>
  );
}
