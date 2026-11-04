"use client";

import { useEffect, useState } from "react";
import { NAV, SITE } from "@/config/site";
import DownloadButton from "./DownloadButton";

/** Compact responsive navigation with in-page section highlighting. */
export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("top");

  useEffect(() => {
    const ids = NAV.map((n) => n.id).filter((id) => id !== "top");
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(e.target.id);
        });
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((el) => obs.observe(el));
    const onScroll = () => {
      if (window.scrollY < 200) setActive("top");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      obs.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-ink/75 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:h-16 sm:px-6">
        <a href="#top" className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.28em] sm:text-base">
          <span className="h-3 w-3 rotate-45 bg-neon-cyan shadow-[0_0_12px_#19d3ff]" aria-hidden />
          {SITE.name}
        </a>

        <nav aria-label="Main" className="ml-8 hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={n.href}
              aria-current={active === n.id ? "true" : undefined}
              className={`rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-widest transition-colors hover:text-white ${
                active === n.id ? "text-neon-cyan" : "text-white/60"
              }`}
            >
              {n.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <DownloadButton className="!min-h-9 !px-4 !py-2 !text-[11px]">Download</DownloadButton>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/20 lg:hidden"
          >
            <span className="relative block h-3 w-5">
              <span className={`absolute left-0 top-0 h-px w-5 bg-white transition ${open ? "translate-y-1.5 rotate-45" : ""}`} />
              <span className={`absolute left-0 top-1.5 h-px w-5 bg-white transition ${open ? "opacity-0" : ""}`} />
              <span className={`absolute left-0 top-3 h-px w-5 bg-white transition ${open ? "-translate-y-1.5 -rotate-45" : ""}`} />
            </span>
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main (mobile)" className="border-t border-white/10 bg-ink/95 px-4 pb-4 lg:hidden">
          <ul className="flex flex-col">
            {NAV.map((n) => (
              <li key={n.id}>
                <a
                  href={n.href}
                  onClick={() => setOpen(false)}
                  aria-current={active === n.id ? "true" : undefined}
                  className={`flex min-h-12 items-center border-b border-white/5 text-sm font-semibold uppercase tracking-widest ${
                    active === n.id ? "text-neon-cyan" : "text-white/75"
                  }`}
                >
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
