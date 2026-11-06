"use client";

import { useEffect, useState } from "react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ARENA_MODEL_URL } from "@/arena/constants";
import { prepareModel, type PreparedModel } from "./prepareModel";

export type LoadMetrics = { transferBytes: number | null; fetchParseMs: number; prepareMs: number };

export type LoadState =
  | { status: "idle" }
  | { status: "loading"; progress: number | null }
  | { status: "ready"; model: PreparedModel; metrics: LoadMetrics }
  | { status: "error"; message: string };

/** Loads and prepares the rooftop GLB once `enabled` is true; disposes GPU data on unmount. */
export function useArenaModel(enabled: boolean): LoadState {
  const [state, setState] = useState<LoadState>({ status: "idle" });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let prepared: PreparedModel | null = null;
    const t0 = performance.now();
    let total: number | null = null;
    new GLTFLoader().load(
      ARENA_MODEL_URL,
      (gltf) => {
        if (cancelled) return;
        try {
          const t1 = performance.now();
          prepared = prepareModel(gltf.scene);
          const t2 = performance.now();
          setState({
            status: "ready",
            model: prepared,
            metrics: { transferBytes: total, fetchParseMs: Math.round(t1 - t0), prepareMs: Math.round(t2 - t1) },
          });
        } catch (e) {
          setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
        }
      },
      (e) => {
        if (cancelled) return;
        if (e.lengthComputable && e.total > 0) {
          total = e.total;
          setState({ status: "loading", progress: e.loaded / e.total });
        }
      },
      (e) => {
        if (!cancelled) setState({ status: "error", message: `${ARENA_MODEL_URL}: ${e instanceof Error ? e.message : "request failed"}` });
      },
    );
    return () => {
      cancelled = true;
      prepared?.dispose();
      setState({ status: "idle" });
    };
  }, [enabled]);

  return state;
}
