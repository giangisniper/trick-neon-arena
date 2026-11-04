import { LINKS, isConfigured } from "@/config/site";

type Props = { children: React.ReactNode; variant?: "primary" | "ghost"; className?: string };

/**
 * Download CTA. With no real URL configured (LINKS.download === null) it falls
 * back to the on-page #download section instead of a made-up link.
 */
export default function DownloadButton({ children, variant = "primary", className = "" }: Props) {
  const url = LINKS.download;
  const configured = isConfigured(url);
  const base =
    "inline-flex min-h-11 items-center justify-center rounded-full px-6 py-3 text-sm font-bold uppercase tracking-widest transition";
  const style =
    variant === "primary"
      ? "bg-gradient-to-r from-neon-magenta to-neon-purple text-white shadow-[0_0_30px_-4px_rgba(255,47,184,0.7)] hover:brightness-110"
      : "border border-white/25 text-white hover:border-neon-cyan hover:text-neon-cyan";
  return (
    <a
      href={configured ? url : "#download"}
      {...(configured ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`${base} ${style} ${className}`}
    >
      {children}
    </a>
  );
}
