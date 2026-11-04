import type { Metadata } from "next";
import Link from "next/link";
import ArenaPage from "@/components/arena/ArenaPage";

export const metadata: Metadata = {
  title: "The Neon Arena — Trick Neon",
  description: "Explore the open-air Neon Arena on top of the Neon Tower.",
};

/** Early version of the dedicated arena page: the standalone viewer, full screen. */
export default function Page() {
  return (
    <>
      <ArenaPage />
      <Link
        href="/"
        className="fixed left-3 top-12 z-[110] rounded-full border border-white/25 bg-black/55 px-3 py-1.5 text-xs uppercase tracking-widest text-white/85 backdrop-blur hover:border-cyan-300/60 sm:left-4 sm:top-14"
      >
        ← Trick Neon
      </Link>
    </>
  );
}
