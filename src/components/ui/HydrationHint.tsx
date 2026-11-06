"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Safety net for "the page's JavaScript never started" (blocked dev assets, failed script
 * download, very old browser). It is part of the server HTML and fades in after a few
 * seconds via pure CSS; once React hydrates, this renders nothing, so working pages never see it.
 */
export default function HydrationHint() {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  if (hydrated) return null;
  return (
    <div
      role="alert"
      className="hydration-hint fixed inset-x-3 bottom-3 z-[200] rounded-lg border border-amber-300/50 bg-black/90 p-3 text-center text-xs text-amber-100 opacity-0"
    >
      This page&apos;s scripts did not load, so menus and 3D views are unavailable. Reload the page; if it persists, check your
      connection (or, on a development server, allow your device&apos;s address in <code>allowedDevOrigins</code>).
    </div>
  );
}
