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

/** Lazily fetches the static seat manifest (not needed for rendering today). */
export async function loadSeatManifest(url: string, signal?: AbortSignal): Promise<SeatManifest> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Seat manifest request failed: ${res.status}`);
  return (await res.json()) as SeatManifest;
}
