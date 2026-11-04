"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import ArenaScene, { type FlyRequest } from "./ArenaScene";
import { CAMERA_PRESETS, DEFAULT_PRESET } from "./presets";
import { prepareModel, type PreparedModel } from "./prepareModel";

/** Lightweight derivative of arena_trick_neon.glb (see scripts/make-web-glb.mjs). */
const MODEL_URL = "/models/arena_trick_neon.web.glb";

type LoadState =
  | { status: "loading"; progress: number | null }
  | { status: "ready"; model: PreparedModel }
  | { status: "error"; message: string };

function detectLowPower(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
}

function useModel(): LoadState {
  const [state, setState] = useState<LoadState>({ status: "loading", progress: null });

  useEffect(() => {
    let cancelled = false;
    let prepared: PreparedModel | null = null;
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        if (cancelled) return;
        try {
          prepared = prepareModel(gltf.scene);
          setState({ status: "ready", model: prepared });
        } catch (e) {
          setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
        }
      },
      (e) => {
        if (!cancelled && e.lengthComputable && e.total > 0) {
          setState({ status: "loading", progress: e.loaded / e.total });
        }
      },
      (e) => {
        if (!cancelled) {
          setState({ status: "error", message: e instanceof Error ? e.message : "Failed to load model" });
        }
      },
    );
    return () => {
      cancelled = true;
      prepared?.dispose();
    };
  }, []);

  return state;
}

export default function ArenaViewer() {
  const load = useModel();
  const [lowPower] = useState(detectLowPower);
  const [bloom, setBloom] = useState(true);
  const [activePreset, setActivePreset] = useState(DEFAULT_PRESET.id);
  const [fly, setFly] = useState<FlyRequest>({ preset: DEFAULT_PRESET, nonce: 0 });
  const [contextLost, setContextLost] = useState(false);
  // This component is client-only (ssr: false), so reading the URL here is safe.
  const [debug] = useState(() => new URLSearchParams(window.location.search).has("debug"));
  const canvasWrap = useRef<HTMLDivElement>(null);

  // Browsers (iOS Safari in particular) may drop the GL context under memory
  // pressure or when the tab is backgrounded. Surface it instead of a black screen.
  useEffect(() => {
    const el = canvasWrap.current;
    if (!el) return;
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    el.addEventListener("webglcontextlost", onLost, true);
    el.addEventListener("webglcontextrestored", onRestored, true);
    return () => {
      el.removeEventListener("webglcontextlost", onLost, true);
      el.removeEventListener("webglcontextrestored", onRestored, true);
    };
  }, []);

  const goTo = useCallback((id: string) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActivePreset(id);
    setFly((f) => ({ preset, nonce: f.nonce + 1 }));
  }, []);

  const pct = load.status === "loading" && load.progress != null ? Math.round(load.progress * 100) : null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#04040a] text-white select-none">
      <div
        ref={canvasWrap}
        className="absolute inset-0 touch-none"
        style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
      >
        <Canvas
          dpr={[1, lowPower ? 1.75 : 2]}
          camera={{ fov: 62, near: 0.05, far: 150, position: DEFAULT_PRESET.position }}
          gl={{
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1,
          }}
        >
          <Suspense fallback={null}>
            {load.status === "ready" && (
              <ArenaScene model={load.model.root} bloom={bloom} lowPower={lowPower} fly={fly} />
            )}
          </Suspense>
        </Canvas>
      </div>

      <header className="pointer-events-none absolute left-0 top-0 p-4 pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))]">
        <h1 className="text-sm font-semibold uppercase tracking-[0.25em] text-white/90">
          Trick Neon Arena
        </h1>
        <p className="mt-1 text-xs text-white/50">
          Drag to look · pinch / scroll to zoom · two fingers / right-drag to pan
        </p>
        {debug && load.status === "ready" && (
          <p className="mt-2 font-mono text-[10px] leading-4 text-cyan-300/80">
            draw calls {load.model.stats.drawCalls} · tris {load.model.stats.triangles.toLocaleString()}
            <br />
            instanced groups {load.model.stats.instanced} · {lowPower ? "low-power" : "full"} quality
          </p>
        )}
      </header>

      <nav
        aria-label="Camera presets"
        className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          aria-pressed={bloom}
          onClick={() => setBloom((b) => !b)}
          className={`rounded-full border px-3 py-1 text-xs backdrop-blur transition-colors ${
            bloom
              ? "border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100"
              : "border-white/20 bg-black/40 text-white/60"
          }`}
        >
          Neon glow {bloom ? "on" : "off"}
        </button>
        <div className="flex max-w-full gap-2 overflow-x-auto px-1 [scrollbar-width:none]">
          {CAMERA_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={activePreset === p.id}
              onClick={() => goTo(p.id)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm backdrop-blur transition-colors ${
                activePreset === p.id
                  ? "border-cyan-300/70 bg-cyan-400/20 text-cyan-50"
                  : "border-white/20 bg-black/50 text-white/80 active:bg-white/10"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </nav>

      {load.status === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#04040a]">
          <p className="text-sm uppercase tracking-[0.3em] text-white/70">Loading arena</p>
          <div className="h-1 w-56 overflow-hidden rounded bg-white/10">
            <div
              className={`h-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 ${pct == null ? "w-1/3 animate-pulse" : ""}`}
              style={pct == null ? undefined : { width: `${pct}%` }}
            />
          </div>
          {pct != null && <p className="font-mono text-xs text-white/40">{pct}%</p>}
        </div>
      )}

      {load.status === "error" && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#04040a] p-6 text-center">
          <p className="text-sm text-red-300">Could not load the arena model.</p>
          <p className="max-w-sm text-xs text-white/50">{load.message}</p>
        </div>
      )}

      {contextLost && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
          <p className="text-sm">The graphics context was lost (the browser reclaimed GPU memory).</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full border border-white/30 px-4 py-2 text-sm"
          >
            Reload
          </button>
        </div>
      )}
    </div>
  );
}
