"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import ArenaExperience from "./ArenaLoader";
import { useViewportState } from "@/components/ui/useViewportState";
import { isLowPowerDevice } from "@/lib/webgl";

const subscribeNoop = () => () => {};

/**
 * Homepage arena section. The 3D experience is mounted lazily (only when the
 * section is near the viewport), paused while off-screen, and on phones it is
 * fully unmounted again when the visitor scrolls far away, freeing GPU memory.
 */
export default function ArenaSection() {
  const { ref, near, visible, everNear } = useViewportState<HTMLDivElement>("80%");
  // Hydration-safe: false on the server and during hydration, real value afterwards.
  const lowPower = useSyncExternalStore(subscribeNoop, isLowPowerDevice, () => false);

  const mounted = everNear && (near || !lowPower);

  return (
    <section id="arena" className="scroll-mt-16 border-t border-white/5 bg-[#04040a] py-16 sm:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-300">The Arena</p>
        <h2 className="mt-3 text-3xl font-bold uppercase tracking-tight sm:text-5xl">The Neon Arena</h2>
        <p className="mt-4 max-w-2xl text-base text-white/65 sm:text-lg">
          An open-air rooftop at the very top of the Neon Tower. The arena is the home of the community — explore it on
          its own, with its own camera.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <Link href="/arena" className="font-medium text-fuchsia-300 underline-offset-4 hover:underline">
            Open the dedicated arena page →
          </Link>
          <span className="text-white/40">Preview of the future /arena experience</span>
        </div>
      </div>

      <div className="mx-auto mt-8 w-full max-w-6xl px-0 sm:px-6">
        <div
          ref={ref}
          className="relative h-[68svh] min-h-[420px] w-full overflow-hidden border-y border-white/10 bg-[#02030b] shadow-[0_0_80px_-20px_rgba(155,92,255,0.5)] sm:h-[min(78vh,720px)] sm:rounded-2xl sm:border"
        >
          {mounted ? (
            <ArenaExperience active={visible} variant="embedded" />
          ) : (
            <div role="status" className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm uppercase tracking-[0.25em] text-white/60">
              <span>Arena loads as you scroll here</span>
              <noscript>
                <span className="text-xs normal-case tracking-normal text-amber-200">The 3D arena needs JavaScript.</span>
              </noscript>
            </div>
          )}
        </div>
        <p className="mx-4 mt-3 text-xs text-white/40 sm:mx-0">
          Swiping inside the 3D view moves the camera. Scroll the page by swiping outside it.
        </p>
      </div>
    </section>
  );
}
