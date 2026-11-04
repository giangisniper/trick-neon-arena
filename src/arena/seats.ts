/**
 * Seat model for the arena. NOTHING here claims, stores or assigns seats yet;
 * it only describes the geometry/metadata layer that later systems build on:
 *
 *   GLB (geometry)  ->  seat manifest (static, generated)  ->  [future] seat
 *   assignments (dynamic: owner, nickname, faction) fetched from a backend.
 *
 * Seat ids are the GLB node names, so they are stable and can become the
 * permanent personal seat ids ("T2-NE-B01-R1-S03", "ROYAL-05").
 */

export type SeatId = string;

export type RegularSeat = {
  id: SeatId;
  kind: "regular";
  /** Tier T1..T4, compass sector (N, NE, E, ...), block, row, seat number. */
  tier: string;
  sector: string;
  block: string;
  row: string;
  seat: string;
  position: [number, number, number];
  /** Rotation around Y in radians. */
  yaw: number;
};

export type RoyalSeat = {
  id: SeatId;
  kind: "royal";
  royalIndex: number;
  position: [number, number, number];
  yaw: number;
};

export type SeatDefinition = RegularSeat | RoyalSeat;

export type SeatManifest = {
  version: 1;
  source: string;
  counts: { regular: number; royal: number };
  seats: SeatDefinition[];
};

/**
 * Future: additional seating rings that extend the hall without touching the
 * original GLB. A ring is described by data and instanced at runtime next to
 * the original 792 + 8 seats; ids must never collide with the manifest.
 */
export type SeatRingDefinition = {
  id: string;
  /** e.g. "EXT-1" — prefix for generated seat ids. */
  idPrefix: string;
  radius: number;
  baseHeight: number;
  rows: number;
  seatsPerRow: number;
  rowRise: number;
};

// ---------------------------------------------------------------------------
// Three SEPARATE concepts. Do not merge them:
//   1. category  — what the seat IS (regular / royal). Fixed by the GLB geometry.
//   2. status    — its lifecycle state (available / claimed / activated).
//   3. owner     — WHO holds it (nickname, faction, avatar, dates). Optional.
// Nothing below stores or assigns anything: with no backend every seat is
// "available" and has no owner. Identities/factions are never invented.
// ---------------------------------------------------------------------------

export type SeatCategory = SeatDefinition["kind"];
export const SEAT_CATEGORIES: readonly SeatCategory[] = ["regular", "royal"];

/** Original tier/group of a seat: T1..T4 for regular seats, "ROYAL" for the Royal Stand. */
export type SeatGroup = "T1" | "T2" | "T3" | "T4" | "ROYAL";
export const SEAT_GROUPS: readonly SeatGroup[] = ["T1", "T2", "T3", "T4", "ROYAL"];
export const REGULAR_TIERS: readonly SeatGroup[] = ["T1", "T2", "T3", "T4"];

export const seatGroup = (seat: SeatDefinition): SeatGroup => (seat.kind === "royal" ? "ROYAL" : (seat.tier as SeatGroup));

export type SeatStatus = "available" | "claimed" | "activated";
export const SEAT_STATUSES: readonly SeatStatus[] = ["available", "claimed", "activated"];

/** Same ids the game uses (provisional until verified). Re-exported from the shared domain. */
export type SeatFaction = "DRONES" | "GLITCH" | "SYNDICATE";

export type SeatOwner = {
  nickname?: string;
  faction?: SeatFaction;
  /** Reference/key of an avatar asset (no uploads exist yet). */
  avatarRef?: string;
  /** ISO dates. */
  claimedAt?: string;
  activatedAt?: string;
};

/** Dynamic state of one seat, kept apart from its static geometry/category. */
export type SeatState = { seatId: SeatId; status: SeatStatus; owner?: SeatOwner };

/** Where seat states will come from (future backend). Today: nothing is claimed. */
export interface SeatStateSource {
  get(seatId: SeatId): SeatState;
}

export const unclaimedSeatStates: SeatStateSource = {
  get: (seatId) => ({ seatId, status: "available" }),
};

/** Lazily fetches the static seat manifest (not needed for rendering today). */
export async function loadSeatManifest(url: string, signal?: AbortSignal): Promise<SeatManifest> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Seat manifest request failed: ${res.status}`);
  return (await res.json()) as SeatManifest;
}
