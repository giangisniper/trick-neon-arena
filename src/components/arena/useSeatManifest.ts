"use client";

import { useEffect, useState } from "react";
import { ARENA_SEAT_MANIFEST_URL } from "@/arena/constants";
import { loadSeatManifest, type SeatManifest } from "@/arena/seats";

export type ManifestState = { status: "idle" | "loading" } | { status: "ready"; manifest: SeatManifest } | { status: "error"; message: string };

/** Fetches the 119 KB seat manifest the first time `enabled` becomes true (never for visitors who don't open the explorer). */
export function useSeatManifest(enabled: boolean, attempt = 0): ManifestState {
  const [state, setState] = useState<ManifestState>({ status: "idle" });
  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    loadSeatManifest(ARENA_SEAT_MANIFEST_URL, ctl.signal)
      .then((manifest) => setState({ status: "ready", manifest }))
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setState({ status: "error", message: e instanceof Error ? e.message : "request failed" });
      });
    return () => ctl.abort();
  }, [enabled, attempt]);
  return enabled && state.status === "idle" ? { status: "loading" } : state;
}
