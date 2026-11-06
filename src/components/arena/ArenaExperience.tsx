"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import ArenaScene, { type FlyRequest } from "./ArenaScene";
import { CAMERA_PRESETS, DEFAULT_PRESET } from "@/arena/presets";
import { useArenaModel } from "./useArenaModel";
import { useSeatManifest } from "./useSeatManifest";
import { SeatDetails, SeatExplorerPanel } from "./SeatExplorer";
import { emptyFilters, matchingSeatIds, type SeatFilters } from "@/arena/seatFilters";
import { unclaimedSeatStates, type SeatId } from "@/arena/seats";
import WebGLFallback from "@/components/ui/WebGLFallback";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import StatusPanel from "@/components/ui/StatusPanel";
import { isLowPowerDevice, isWebGLAvailable } from "@/lib/webgl";

type Props = {
  /** Render loop runs only while true (section on screen / tab visible). */
  active: boolean;
  /** Called once this component has mounted (its script chunk loaded). */
  onReady?: () => void;
  /** "embedded" lives inside a page section; "page" fills the viewport (/arena). */
  variant: "embedded" | "page";
};

/**
 * The standalone Neon Arena: its own camera, controls and render loop. It knows
 * nothing about the tower or the rest of the website.
 */
export default function ArenaExperience({ active, variant, onReady }: Props) {
  useEffect(() => onReady?.(), [onReady]);
  const rootRef = useRef<HTMLDivElement>(null);
  const [webgl] = useState(isWebGLAvailable);
  const [lowPower] = useState(isLowPowerDevice);
  const [debug] = useState(() => new URLSearchParams(window.location.search).has("debug"));
  const load = useArenaModel(webgl);
  const [bloom, setBloom] = useState(true);
  const [activePreset, setActivePreset] = useState<string | null>(DEFAULT_PRESET.id);
  const [fly, setFly] = useState<FlyRequest>({ presetId: DEFAULT_PRESET.id, nonce: 0 });

  // --- seat explorer (selection, search, filters). Seat STATE comes from a source; today nothing is claimed.
  const states = unclaimedSeatStates;
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<SeatId | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SeatFilters>(emptyFilters);
  const [manifestAttempt, setManifestAttempt] = useState(0);
  const manifest = useSeatManifest(explorerOpen || selectedId !== null, manifestAttempt);
  const matchIds = useMemo(
    () => (manifest.status === "ready" ? matchingSeatIds(manifest.manifest.seats, filters, states) : null),
    [manifest, filters, states],
  );
  const selectedSeat = useMemo(
    () => (manifest.status === "ready" && selectedId ? (manifest.manifest.seats.find((s) => s.id === selectedId) ?? null) : null),
    [manifest, selectedId],
  );
  const selectSeat = useCallback((id: SeatId | null) => {
    setSelectedId(id);
    if (id) {
      setActivePreset(null);
      setFly((f) => ({ seatId: id, nonce: f.nonce + 1 }));
    }
  }, []);
  const [contextLost, setContextLost] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [started, setStarted] = useState(false); // first frame really rendered
  const [stalled, setStalled] = useState(false); // model ready but nothing rendered for a while
  const [renderFailed, setRenderFailed] = useState(false); // renders, but output is black even without glow
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onFirstFrame = useCallback(() => setStarted(true), []);
  const bloomOn = useRef(true);
  useEffect(() => {
    bloomOn.current = bloom;
  }, [bloom]);
  const onProbe = useCallback((black: boolean) => {
    if (!black) return;
    // Black output: first drop the glow post-processing (the most device-sensitive part), then give up loudly.
    if (bloomOn.current) {
      setNotice("Neon glow was turned off because it rendered a blank image on this device.");
      setBloom(false);
    } else {
      setRenderFailed(true);
    }
  }, []);

  // Pause when the tab is hidden too (iOS may reclaim GPU memory from busy background tabs).
  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Browsers may drop the GL context under memory pressure. three.js restores its
  // resources automatically when the context comes back; we just tell the visitor.
  useEffect(() => {
    const el = rootRef.current;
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

  // Fullscreen: native API where it exists (desktop, iPad); CSS overlay otherwise (iPhone Safari).
  const toggleExpanded = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    if (!expanded) {
      setExpanded(true);
      if (document.fullscreenEnabled && el.requestFullscreen) el.requestFullscreen().catch(() => {});
    } else {
      setExpanded(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }, [expanded]);

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, [expanded]);

  const goTo = useCallback((id: string) => {
    setActivePreset(id);
    setFly((f) => ({ presetId: id, nonce: f.nonce + 1 }));
  }, []);
  const clearAndOverview = useCallback(() => {
    setSelectedId(null);
    goTo(DEFAULT_PRESET.id);
  }, [goTo]);

  // Model is ready and the view is supposed to be running, yet no frame arrived: say so instead of staying blank.
  const waitingForFrame = load.status === "ready" && active && tabVisible && !started;
  useEffect(() => {
    if (!waitingForFrame) return;
    const t = window.setTimeout(() => setStalled(true), 12000);
    return () => window.clearTimeout(t);
  }, [waitingForFrame]);

  const pct = load.status === "loading" && load.progress != null ? Math.round(load.progress * 100) : null;
  const running = active && tabVisible && !contextLost;

  if (!webgl) return <WebGLFallback title="Neon Arena" />;

  return (
    <div
      ref={rootRef}
      className={`${expanded || variant === "page" ? "fixed inset-0 z-[100]" : "relative h-full w-full"} select-none overflow-hidden bg-[#02030b] text-white`}
    >
      <div className="absolute inset-0 touch-none" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}>
        <ErrorBoundary
          key={attempt}
          fallback={(error) => (
            <StatusPanel
              tone="error"
              title="3D graphics failed to start"
              detail={error.message}
              actions={[{ label: "Try again", onClick: () => setAttempt((a) => a + 1) }, { label: "Reload page", onClick: () => window.location.reload() }]}
            />
          )}
        >
        <Canvas
          frameloop={running ? "always" : "never"}
          dpr={[1, lowPower ? 1.75 : 2]}
          camera={{ fov: 58, near: 0.1, far: 140, position: DEFAULT_PRESET.position(1.6) }}
          gl={{
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1,
          }}
          aria-label="Interactive 3D Neon Arena"
        >
          {load.status === "ready" && (
            <ArenaScene model={load.model.root} bloom={bloom} lowPower={lowPower} fly={fly} idleOrbit captureWheel={variant === "page" || expanded} seats={load.model.seats} selectedSeatId={selectedId} matchIds={matchIds} onSeatPick={selectSeat} onFirstFrame={onFirstFrame} onProbe={onProbe} debug={debug} />
          )}
        </Canvas>
        </ErrorBoundary>
      </div>

      {/* top-left: instructions */}
      <div className="pointer-events-none absolute left-0 top-0 p-3 sm:p-4">
        <p className={`rounded-md bg-black/45 px-2.5 py-1.5 text-[11px] leading-4 text-white/70 backdrop-blur-sm sm:text-xs ${explorerOpen || selectedId ? "max-sm:hidden" : ""}`}>
          {lowPower
            ? "Drag to look · pinch to zoom · two fingers to pan"
            : variant === "page" || expanded
              ? "Drag to look · scroll to zoom · right-drag to pan"
              : "Drag to look · click, then scroll to zoom · right-drag to pan"}
        </p>
        {debug && load.status === "ready" && (
          <p className="mt-2 font-mono text-[10px] leading-4 text-cyan-300/80">
            draw calls {load.model.stats.drawCalls} · tris {load.model.stats.triangles.toLocaleString()}
            <br />
            nodes {load.model.stats.nodes} · instanced groups {load.model.stats.instanced} · {lowPower ? "low-power" : "full"}
            <br />
            fetch+parse {load.metrics.fetchParseMs} ms · prepare {load.metrics.prepareMs} ms
          </p>
        )}
      </div>

      {/* top-right: view controls */}
      <div className="absolute right-0 top-0 flex gap-2 p-3 sm:p-4">
        <button type="button" onClick={() => setExplorerOpen((o) => !o)} aria-pressed={explorerOpen} className={`${ctrlBtn} ${explorerOpen ? "!border-cyan-300/70 !text-cyan-100" : ""}`}>
          Seats
        </button>
        <button type="button" onClick={() => goTo(DEFAULT_PRESET.id)} className={ctrlBtn}>
          Reset camera
        </button>
        <button type="button" onClick={toggleExpanded} aria-pressed={expanded} className={ctrlBtn}>
          {expanded ? "Exit fullscreen" : "Fullscreen"}
        </button>
      </div>

      {explorerOpen && (
        <SeatExplorerPanel
          manifest={manifest}
          onRetry={() => setManifestAttempt((a) => a + 1)}
          states={states}
          query={query}
          onQuery={setQuery}
          filters={filters}
          onFilters={setFilters}
          matchIds={matchIds}
          selected={selectedSeat}
          onSelect={selectSeat}
          onClear={() => setSelectedId(null)}
          onOverview={clearAndOverview}
          onClose={() => setExplorerOpen(false)}
        />
      )}
      {!explorerOpen && selectedSeat && (
        <div className="absolute bottom-[7.4rem] left-2 z-10 w-[min(19rem,calc(100%-1rem))]">
          <SeatDetails seat={selectedSeat} states={states} onClear={() => setSelectedId(null)} onOverview={clearAndOverview} compact />
        </div>
      )}

      <nav
        aria-label="Arena camera presets"
        className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          aria-pressed={bloom}
          onClick={() => setBloom((b) => !b)}
          className={`rounded-full border px-3 py-1 text-xs backdrop-blur transition-colors ${
            bloom ? "border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100" : "border-white/20 bg-black/40 text-white/60"
          }`}
        >
          Neon glow {bloom ? "on" : "off"}
        </button>
        <div className="flex max-w-full gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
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

      {load.status === "ready" && !started && !stalled && (
        <div className="absolute inset-0"><StatusPanel tone="loading" title="Starting 3D" /></div>
      )}

      {(stalled && !started) || renderFailed ? (
        <div className="absolute inset-0">
          <StatusPanel
            tone="error"
            title={renderFailed ? "The 3D view rendered a blank image" : "The 3D view did not start"}
            detail="Your browser may be low on graphics memory or blocking WebGL. Close other tabs and try again."
            actions={[{ label: "Reload page", onClick: () => window.location.reload() }]}
          />
        </div>
      ) : null}

      {notice && (
        <p className="pointer-events-none absolute inset-x-0 top-14 mx-auto w-fit max-w-[90%] rounded-md bg-black/70 px-3 py-1.5 text-center text-xs text-amber-200">{notice}</p>
      )}

      {(load.status === "idle" || load.status === "loading") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#02030b]">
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
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#02030b] p-6 text-center">
          <p className="text-sm text-red-300">Could not load the arena model.</p>
          <p className="max-w-sm break-words text-xs text-white/50">{load.message}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-2 rounded-full border border-white/30 px-4 py-2 text-sm">
            Reload page
          </button>
        </div>
      )}

      {contextLost && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
          <p className="text-sm">The graphics context was lost (the browser reclaimed GPU memory). Waiting for it to recover…</p>
          <button type="button" onClick={() => window.location.reload()} className="rounded-full border border-white/30 px-4 py-2 text-sm">
            Reload
          </button>
        </div>
      )}

      {expanded && variant === "embedded" && (
        <button
          type="button"
          onClick={toggleExpanded}
          aria-label="Exit fullscreen"
          className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-white/30 bg-black/60 px-4 py-1.5 text-xs backdrop-blur sm:hidden"
        >
          Close ✕
        </button>
      )}
    </div>
  );
}

const ctrlBtn =
  "rounded-full border border-white/20 bg-black/50 px-3 py-1.5 text-xs text-white/85 backdrop-blur transition-colors hover:border-cyan-300/60 active:bg-white/10";
