"use client";

import { useMemo } from "react";
import { REGULAR_TIERS, SEAT_CATEGORIES, SEAT_STATUSES, seatGroup, type SeatCategory, type SeatDefinition, type SeatGroup, type SeatId, type SeatStateSource, type SeatStatus } from "@/arena/seats";
import { filtersActive, searchSeats, type SeatFilters } from "@/arena/seatFilters";
import type { ManifestState } from "./useSeatManifest";

const STATUS_STYLE: Record<SeatStatus, string> = {
  available: "border-cyan-300/60 text-cyan-200",
  claimed: "border-fuchsia-400/60 text-fuchsia-200",
  activated: "border-emerald-400/60 text-emerald-200",
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function toggleIn<T>(set: ReadonlySet<T>, v: T): Set<T> {
  const n = new Set(set);
  if (!n.delete(v)) n.add(v);
  return n;
}

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3 text-xs transition-colors ${on ? "border-cyan-300/80 bg-cyan-400/20 text-cyan-50" : "border-white/20 bg-black/40 text-white/70 hover:border-white/40"}`;

type PanelProps = {
  manifest: ManifestState;
  onRetry: () => void;
  states: SeatStateSource;
  query: string;
  onQuery: (q: string) => void;
  filters: SeatFilters;
  onFilters: (f: SeatFilters) => void;
  matchIds: ReadonlySet<SeatId> | null;
  selected: SeatDefinition | null;
  onSelect: (id: SeatId) => void;
  onClear: () => void;
  onOverview: () => void;
  onClose: () => void;
};

/** Search + filters + results (+ current selection) for the 800 seats. Pure DOM; never touches the 3D scene directly. */
export function SeatExplorerPanel(p: PanelProps) {
  const seats = p.manifest.status === "ready" ? p.manifest.manifest.seats : null;
  const results = useMemo(() => (seats ? searchSeats(seats, p.query, p.matchIds, 40) : []), [seats, p.query, p.matchIds]);
  const total = seats?.length ?? 800;
  const shown = p.matchIds ? p.matchIds.size : total;
  const f = p.filters;
  const emptyStatus = f.statuses.size > 0 && !f.statuses.has("available") && shown === 0;

  return (
    <section
      aria-label="Seat explorer"
      className="absolute left-2 right-2 top-14 z-20 flex max-h-[44%] flex-col gap-3 overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#05060f]/90 p-3 text-white shadow-[0_0_40px_-12px_rgba(155,92,255,0.7)] backdrop-blur-md sm:left-auto sm:right-3 sm:top-16 sm:max-h-[calc(100%-10rem)] sm:w-80"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-[0.25em] text-cyan-200">Seat explorer</h3>
        <button type="button" onClick={p.onClose} aria-label="Close seat explorer" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-sm">
          ✕
        </button>
      </div>

      {p.selected && <SeatDetails seat={p.selected} states={p.states} onClear={p.onClear} onOverview={p.onOverview} compact />}

      <div>
        <label htmlFor="seat-search" className="sr-only">
          Search by seat ID
        </label>
        <input
          id="seat-search"
          type="search"
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
          placeholder="Seat ID, e.g. ROYAL-03 or T2-NE-B01-R1-S03"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          // 16px font: iOS Safari zooms the page on focus for smaller inputs.
          className="min-h-11 w-full rounded-lg border border-white/20 bg-black/50 px-3 font-mono text-base text-white placeholder:text-xs placeholder:text-white/35 focus:border-cyan-300/70 focus:outline-none"
        />
        {p.manifest.status === "loading" && <p className="mt-2 text-xs text-white/50">Loading seat list…</p>}
        {p.manifest.status === "error" && (
          <p className="mt-2 text-xs text-red-300">
            Seat list failed to load ({p.manifest.message}).{" "}
            <button type="button" onClick={p.onRetry} className="underline">
              Retry
            </button>
          </p>
        )}
        {p.query.trim() && seats && (
          <ul className="mt-2 max-h-40 divide-y divide-white/5 overflow-y-auto rounded-lg border border-white/10" aria-label="Search results">
            {results.length === 0 && <li className="px-3 py-2 text-xs text-white/50">No seat matches “{p.query.trim()}”.</li>}
            {results.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => p.onSelect(s.id)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left hover:bg-white/5">
                  <span className="font-mono text-sm">{s.id}</span>
                  <span className="text-[10px] uppercase tracking-widest text-white/45">{seatGroup(s)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Filters</legend>
        <FilterRow label="Tier">
          {REGULAR_TIERS.map((t) => (
            <button key={t} type="button" aria-pressed={f.tiers.has(t)} className={chip(f.tiers.has(t))} onClick={() => p.onFilters({ ...f, tiers: toggleIn<SeatGroup>(f.tiers, t) })}>
              {t}
            </button>
          ))}
        </FilterRow>
        <FilterRow label="Type">
          {SEAT_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={f.categories.has(c)} className={chip(f.categories.has(c))} onClick={() => p.onFilters({ ...f, categories: toggleIn<SeatCategory>(f.categories, c) })}>
              {cap(c)}
            </button>
          ))}
        </FilterRow>
        <FilterRow label="Status">
          {SEAT_STATUSES.map((st) => (
            <button key={st} type="button" aria-pressed={f.statuses.has(st)} className={chip(f.statuses.has(st))} onClick={() => p.onFilters({ ...f, statuses: toggleIn<SeatStatus>(f.statuses, st) })}>
              {cap(st)}
            </button>
          ))}
        </FilterRow>
      </fieldset>

      <div className="flex items-center justify-between text-xs text-white/60">
        <span aria-live="polite">
          {filtersActive(f) ? `${shown} of ${total} seats match` : `${total} seats`}
        </span>
        {filtersActive(f) && (
          <button type="button" className="min-h-9 underline" onClick={() => p.onFilters({ tiers: new Set(), categories: new Set(), statuses: new Set() })}>
            Clear filters
          </button>
        )}
      </div>
      {emptyStatus && <p className="text-xs text-white/50">No seats are claimed or activated yet — claiming is not live, so every seat is Available.</p>}
    </section>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-[10px] uppercase tracking-widest text-white/40">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** Identifier, tier/group, category and status of one seat. Owner fields appear only when real data exists. */
export function SeatDetails({ seat, states, onClear, onOverview, compact = false }: { seat: SeatDefinition; states: SeatStateSource; onClear: () => void; onOverview: () => void; compact?: boolean }) {
  const st = states.get(seat.id);
  return (
    <div className={`rounded-lg border ${seat.kind === "royal" ? "border-amber-300/60" : "border-cyan-300/50"} bg-black/60 p-3`} aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-white/45">Selected seat</p>
          <p className="mt-0.5 break-all font-mono text-base font-semibold">{seat.id}</p>
        </div>
        <button type="button" onClick={onClear} aria-label="Clear selection" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 text-sm">
          ✕
        </button>
      </div>
      {compact ? (
        // One compact line so the card never hides much of the arena on a phone.
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="sr-only">Tier / group:</span>
          <span>{seatGroup(seat) === "ROYAL" ? "Royal Stand" : seatGroup(seat)}</span>
          <span aria-hidden className="text-white/30">·</span>
          <span className="sr-only">Category:</span>
          <span>{cap(seat.kind)}</span>
          <span aria-hidden className="text-white/30">·</span>
          <span className="sr-only">Status:</span>
          <span className={`rounded-full border px-2 py-0.5 text-[11px] uppercase tracking-wider ${STATUS_STYLE[st.status]}`}>{cap(st.status)}</span>
        </p>
      ) : (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-white/45">Tier / group</dt>
          <dd>{seatGroup(seat) === "ROYAL" ? "Royal Stand" : seatGroup(seat)}</dd>
          <dt className="text-white/45">Category</dt>
          <dd>{cap(seat.kind)}</dd>
          <dt className="text-white/45">Status</dt>
          <dd>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] uppercase tracking-wider ${STATUS_STYLE[st.status]}`}>{cap(st.status)}</span>
          </dd>
          {seat.kind === "regular" && (
            <>
              <dt className="text-white/45">Location</dt>
              <dd>
                Sector {seat.sector} · {seat.block} · {seat.row} · {seat.seat}
              </dd>
            </>
          )}
          {st.owner?.nickname && (
            <>
              <dt className="text-white/45">Owner</dt>
              <dd>{st.owner.nickname}</dd>
            </>
          )}
        </dl>
      )}
      <button type="button" onClick={onOverview} className="mt-2 min-h-10 w-full rounded-full border border-white/25 text-xs uppercase tracking-widest hover:border-cyan-300/70">
        Clear &amp; back to overview
      </button>
    </div>
  );
}
