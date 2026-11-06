import { COMMUNITY_CARDS, FACTIONS, LINKS, NEWS_PLACEHOLDERS, SITE, isConfigured } from "@/config/site";
import DownloadButton from "./DownloadButton";

const eyebrow = "text-xs font-semibold uppercase tracking-[0.3em]";
const h2 = "mt-3 text-3xl font-bold uppercase tracking-tight sm:text-5xl";
const wrap = "mx-auto w-full max-w-6xl px-4 sm:px-6";

export function GameSection() {
  return (
    <section id="game" className="scroll-mt-16 bg-ink py-16 sm:py-24">
      <div className={wrap}>
        <p className={`${eyebrow} text-neon-magenta`}>The Game</p>
        <h2 className={h2}>Trick Neon</h2>
        <p className="mt-4 max-w-2xl text-base text-white/65 sm:text-lg">
          Trick Neon is a futuristic cyberpunk strategic card game. The arena and the tower below are the world around
          it: where the community gathers, and where the game&apos;s chapters live.
        </p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-3" aria-label="Factions (provisional labels)">
          {FACTIONS.map((f) => {
            const c = f.accent === "cyan" ? "#19d3ff" : f.accent === "magenta" ? "#ff2fb8" : "#f5b942";
            return (
              <li
                key={f.id}
                className="rounded-2xl border bg-white/[0.03] p-6"
                style={{ borderColor: `${c}55`, boxShadow: `inset 0 0 40px -24px ${c}` }}
              >
                <p className="text-2xl font-black uppercase tracking-widest" style={{ color: c }}>{f.label}</p>
                <p className="mt-3 text-sm text-white/50">Faction details will be added once confirmed with the game.</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function CommunitySection() {
  return (
    <section id="community" className="scroll-mt-16 border-t border-white/5 bg-ink py-16 sm:py-24">
      <div className={wrap}>
        <p className={`${eyebrow} text-neon-cyan`}>Community</p>
        <h2 className={h2}>The arena is home</h2>
        <p className="mt-4 max-w-2xl text-base text-white/65 sm:text-lg">
          Community spaces, competitions and rankings will grow around the Neon Arena.
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {COMMUNITY_CARDS.map((c) => (
            <article key={c.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-neon-purple">{c.status}</p>
              <h3 className="mt-3 text-xl font-bold uppercase">{c.title}</h3>
              <p className="mt-2 text-sm text-white/60">{c.body}</p>
            </article>
          ))}
        </div>
        {isConfigured(LINKS.discord) && (
          <a href={LINKS.discord} target="_blank" rel="noopener noreferrer" className="mt-8 inline-block text-neon-cyan underline-offset-4 hover:underline">
            Join the community →
          </a>
        )}
      </div>
    </section>
  );
}

export function NewsSection() {
  return (
    <section id="news" className="scroll-mt-16 border-t border-white/5 bg-navy py-16 sm:py-24">
      <div className={wrap}>
        <p className={`${eyebrow} text-royal-gold`}>News / Media</p>
        <h2 className={h2}>News &amp; media</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {NEWS_PLACEHOLDERS.map((n) => (
            <article key={n.id} className="rounded-2xl border border-white/10 bg-ink/60 p-6">
              <div className="mb-4 h-24 rounded-lg bg-[linear-gradient(135deg,rgba(155,92,255,0.25),rgba(25,211,255,0.12))]" aria-hidden />
              <h3 className="text-lg font-bold uppercase">{n.title}</h3>
              <p className="mt-2 text-sm text-white/60">{n.body}</p>
              <p className="mt-3 text-[11px] uppercase tracking-[0.25em] text-white/35">Coming soon</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DownloadSection() {
  const configured = isConfigured(LINKS.download);
  return (
    <section id="download" className="scroll-mt-16 border-t border-white/5 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,47,184,0.18),transparent_60%),#04040a] py-16 sm:py-24">
      <div className={`${wrap} text-center`}>
        <h2 className={h2}>Download {SITE.name}</h2>
        <p className="mx-auto mt-4 max-w-xl text-white/65">
          {configured
            ? "Get the game and claim your place."
            : "Download links are not published yet. They will appear here as soon as the game is available."}
        </p>
        <div className="mt-8 flex justify-center">
          {configured ? (
            <DownloadButton>Download the Game</DownloadButton>
          ) : (
            <span className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-6 py-3 text-sm font-bold uppercase tracking-widest text-white/50">
              Coming soon
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-ink py-8">
      <div className={`${wrap} flex flex-col gap-2 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between`}>
        <p>© {SITE.name}. All rights reserved.</p>
        <p>Website prototype — content and links are placeholders.</p>
      </div>
    </footer>
  );
}
