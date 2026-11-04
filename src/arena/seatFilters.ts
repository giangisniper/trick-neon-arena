import { REGULAR_TIERS, SEAT_CATEGORIES, SEAT_STATUSES, seatGroup, type SeatCategory, type SeatDefinition, type SeatGroup, type SeatId, type SeatStateSource, type SeatStatus } from "./seats";

/** Empty set = "no restriction" for that facet. */
export type SeatFilters = {
  tiers: ReadonlySet<SeatGroup>; // applies to regular seats only (Royal seats have no tier)
  categories: ReadonlySet<SeatCategory>;
  statuses: ReadonlySet<SeatStatus>;
};

export const emptyFilters = (): SeatFilters => ({ tiers: new Set(), categories: new Set(), statuses: new Set() });

export const filtersActive = (f: SeatFilters) => f.tiers.size + f.categories.size + f.statuses.size > 0;

export function seatMatches(seat: SeatDefinition, f: SeatFilters, states: SeatStateSource): boolean {
  if (f.categories.size && !f.categories.has(seat.kind)) return false;
  if (f.tiers.size && seat.kind === "regular" && !f.tiers.has(seatGroup(seat))) return false;
  // A tier filter with no category filter means "these tiers": Royal seats have no tier, so they drop out.
  if (f.tiers.size && seat.kind === "royal" && !f.categories.has("royal")) return false;
  if (f.statuses.size && !f.statuses.has(states.get(seat.id).status)) return false;
  return true;
}

/** Ids of all seats passing the filters, or null when no filter is active (= everything). */
export function matchingSeatIds(seats: readonly SeatDefinition[], f: SeatFilters, states: SeatStateSource): Set<SeatId> | null {
  if (!filtersActive(f)) return null;
  const out = new Set<SeatId>();
  for (const s of seats) if (seatMatches(s, f, states)) out.add(s.id);
  return out;
}

/**
 * Search: exact (case-insensitive) full-id matches first, then ids containing the text.
 * Results are limited to seats that also pass the active filters.
 */
export function searchSeats(seats: readonly SeatDefinition[], query: string, allowed: ReadonlySet<SeatId> | null, limit = 50): SeatDefinition[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const exact: SeatDefinition[] = [];
  const partial: SeatDefinition[] = [];
  for (const s of seats) {
    if (allowed && !allowed.has(s.id)) continue;
    const id = s.id.toUpperCase();
    if (id === q) exact.push(s);
    else if (id.includes(q)) partial.push(s);
  }
  return [...exact, ...partial].slice(0, limit);
}

export { REGULAR_TIERS, SEAT_CATEGORIES, SEAT_STATUSES };
