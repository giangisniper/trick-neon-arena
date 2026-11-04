"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import TowerCanvas from "./TowerLoader";
import WebGLFallback from "@/components/ui/WebGLFallback";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import StatusPanel from "@/components/ui/StatusPanel";
import { useViewportState } from "@/components/ui/useViewportState";
import { isWebGLAvailable } from "@/lib/webgl";
import { ACCENT_HEX, TOWER_FLOORS, TOWER_LAYOUT, TOWER_ROOFTOP } from "@/config/tower";

const noop = () => () => {};

/**
 * The Neon Tower overview: a separate, lightweight experience (own canvas,
 * on-demand rendering, limited rotation). The floor list and info panel are plain
 * DOM so floors stay selectable on any device, with or without WebGL.
 */
export default function TowerSection() {
  const { ref, near, visible, everNear } = useViewportState<HTMLDivElement>("60%");
  const webgl = useSyncExternalStore(noop, isWebGLAvailable, () => true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const [towerReady, setTowerReady] = useState(false);
  const [towerSlow, setTowerSlow] = useState(false);
  const onReady = useCallback(() => setTowerReady(true), []);
  useEffect(() => {
    if (!everNear || towerReady) return;
    const t = window.setTimeout(() => setTowerSlow(true), 15000);
    return () => window.clearTimeout(t);
  }, [everNear, towerReady]);

  const floorsTopDown = [...TOWER_FLOORS].reverse();
  const selectedFloor = TOWER_FLOORS.find((f) => f.id === selectedId) ?? null;
  const rooftopSelected = selectedId === TOWER_ROOFTOP.id;
  const accent = rooftopSelected ? ACCENT_HEX[TOWER_ROOFTOP.accent] : selectedFloor ? ACCENT_HEX[selectedFloor.accent] : "#9b5cff";

  return (
    <section id="tower" className="scroll-mt-16 border-t border-white/5 bg-gradient-to-b from-[#04040a] via-[#070716] to-[#04040a] py-16 sm:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-fuchsia-300">The Tower</p>
        <h2 className="mt-3 text-3xl font-bold uppercase tracking-tight sm:text-5xl">The Neon Tower</h2>
        <p className="mt-4 max-w-2xl text-base text-white/65 sm:text-lg">
          A gigantic futuristic megastructure. The Neon Arena crowns it on an open-air rooftop; the floors below are the
          environments and chapters of the game. Select a level to inspect it.
        </p>

        <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {/* 3D overview */}
          <div
            ref={ref}
            className="relative h-[480px] overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_50%_20%,rgba(155,92,255,0.22),transparent_55%),linear-gradient(#0a0820,#04040a)] sm:h-[620px]"
          >
            {webgl ? (
              towerSlow && !towerReady ? (
                <StatusPanel
                  tone="error"
                  title="The tower view is taking too long"
                  detail="The 3D scripts did not finish loading. The level list still works."
                  actions={[{ label: "Reload page", onClick: () => window.location.reload() }]}
                />
              ) : everNear ? (
                <ErrorBoundary
                  fallback={(error, retry) => (
                    <StatusPanel
                      tone="error"
                      title="The tower view could not start"
                      detail={error.message}
                      actions={[{ label: "Try again", onClick: retry }]}
                    />
                  )}
                >
                  <TowerCanvas onReady={onReady} running={visible && near} selectedId={selectedId} onSelect={setSelectedId} labelRef={labelRef} />
                </ErrorBoundary>
              ) : (
                <StatusPanel tone="loading" title="Tower view loads as you scroll" />
              )
            ) : (
              <WebGLFallback title="Neon Tower" />
            )}
            <div
              ref={labelRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-end opacity-0 transition-opacity"
            >
              {(selectedFloor || rooftopSelected) && (
                <div className="-translate-y-1/2 flex w-[55%] items-center">
                  <span className="h-px flex-1" style={{ background: `linear-gradient(90deg, transparent, ${accent})` }} />
                  <span
                    className="rounded-md border px-2 py-1 text-[11px] font-semibold uppercase tracking-widest backdrop-blur"
                    style={{ borderColor: accent, color: accent, background: "rgba(4,4,10,0.7)" }}
                  >
                    {rooftopSelected ? TOWER_ROOFTOP.name : selectedFloor?.name}
                  </span>
                </div>
              )}
            </div>
            <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-white/35">
              Drag sideways to rotate · tap a level
            </p>
          </div>

          {/* floor selector + info */}
          <div className="flex flex-col gap-4">
            <div
              aria-live="polite"
              className="min-h-[176px] rounded-2xl border bg-white/[0.03] p-5 transition-colors"
              style={{ borderColor: selectedId ? accent : "rgba(255,255,255,0.1)" }}
            >
              {rooftopSelected ? (
                <>
                  <p className="text-xs uppercase tracking-[0.25em]" style={{ color: accent }}>{TOWER_ROOFTOP.subtitle}</p>
                  <h3 className="mt-2 text-2xl font-bold uppercase">{TOWER_ROOFTOP.name}</h3>
                  <p className="mt-3 text-sm text-white/70">{TOWER_ROOFTOP.summary}</p>
                  <a href="#arena" className="mt-4 inline-block text-sm font-medium underline-offset-4 hover:underline" style={{ color: accent }}>
                    Explore the arena ↑
                  </a>
                </>
              ) : selectedFloor ? (
                <>
                  <p className="text-xs uppercase tracking-[0.25em]" style={{ color: accent }}>
                    Level {String(selectedFloor.level).padStart(2, "0")}
                    {selectedFloor.chapter ? ` · ${selectedFloor.chapter}` : ""}
                    {selectedFloor.provisional && " (provisional)"}
                  </p>
                  <h3 className="mt-2 text-2xl font-bold uppercase">{selectedFloor.name}</h3>
                  <p className="mt-3 text-sm text-white/70">{selectedFloor.summary}</p>
                  {selectedFloor.details && (
                    <ul className="mt-3 list-disc pl-5 text-sm text-white/70">
                      {selectedFloor.details.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  )}
                  {selectedFloor.provisional && (
                    <p className="mt-3 text-xs text-white/40">Chapter label is provisional until verified against the game.</p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-xs uppercase tracking-[0.25em] text-white/40">Select a level</p>
                  <h3 className="mt-2 text-2xl font-bold uppercase text-white/80">The Neon Tower</h3>
                  <p className="mt-3 text-sm text-white/60">
                    Choose the rooftop or any floor in the tower, or in this list, to see its details.
                  </p>
                  {TOWER_LAYOUT.placeholderLayout && <p className="mt-3 text-xs text-white/40">{TOWER_LAYOUT.placeholderNote}</p>}
                </>
              )}
            </div>

            <ol className="flex flex-col gap-2" aria-label="Tower levels, top to bottom">
              <li>
                <FloorButton
                  active={rooftopSelected}
                  color={ACCENT_HEX[TOWER_ROOFTOP.accent]}
                  title={`Rooftop — ${TOWER_ROOFTOP.name}`}
                  meta="Open-air arena"
                  onClick={() => setSelectedId(TOWER_ROOFTOP.id)}
                />
              </li>
              {floorsTopDown.map((f) => (
                <li key={f.id}>
                  <FloorButton
                    active={f.id === selectedId}
                    color={ACCENT_HEX[f.accent]}
                    title={f.name}
                    meta={f.chapter ?? "—"}
                    onClick={() => setSelectedId(f.id)}
                  />
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

function FloorButton(props: { active: boolean; color: string; title: string; meta: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      onClick={props.onClick}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl border px-4 py-2 text-left text-sm transition-colors hover:bg-white/5"
      style={{
        borderColor: props.active ? props.color : "rgba(255,255,255,0.1)",
        background: props.active ? `${props.color}1f` : undefined,
        boxShadow: props.active ? `0 0 24px -8px ${props.color}` : undefined,
      }}
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: props.color, boxShadow: `0 0 8px ${props.color}` }} />
      <span className="font-semibold uppercase tracking-wide">{props.title}</span>
      <span className="ml-auto text-xs uppercase tracking-widest text-white/45">{props.meta}</span>
    </button>
  );
}
