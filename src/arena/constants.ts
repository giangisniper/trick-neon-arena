/**
 * Arena domain constants. Pure data: no React, no three.js, so the arena stays
 * reusable (e.g. a future /arena page, tower scene or server code can import it).
 * Units are metres, Y up. The arena sits at the origin.
 */

/** Web-ready, roof-less derivative of arena_trick_neon.glb (see scripts/build-arena-variants.mjs). */
export const ARENA_MODEL_URL = "/models/arena_rooftop.web.glb";

/** Static seat metadata extracted from the original GLB at build time. */
export const ARENA_SEAT_MANIFEST_URL = "/data/arena-seats.v1.json";

/** Region the viewer camera is allowed to occupy. Prevents black frames from
 *  leaving the building (back-face culled walls) or dipping under the floor. */
export const ARENA_CAMERA_BOUNDS = {
  /**
   * Camera may not go below this height (floor is y = 0). 1.0 m keeps the view
   * above the table rim (0.9 m): beneath it the table's pedestal ribs
   * intentionally intersect the neon base strip and read as glitches.
   */
  minY: 1.0,
  /** Highest allowed camera height. */
  maxY: 34,
  /** Max horizontal distance from the arena axis below the wall top (walls stand at ~21.7-22.5). */
  maxRadius: 21,
  /** Above the perimeter wall (17 m) the open sky lets the camera sit further out, blending in smoothly. */
  wallTop: 17,
  outerRadius: 36,
  outerRampMetres: 6,
  /** Orbit/pan target is kept inside this cylinder. */
  target: { maxRadius: 22, minY: 0, maxY: 14 },
} as const;

/** Allowed horizontal radius at camera height y: inside the walls, widening above the roofline. */
export function maxCameraRadius(y: number): number {
  const b = ARENA_CAMERA_BOUNDS;
  const k = Math.min(Math.max((y - b.wallTop) / b.outerRampMetres, 0), 1);
  return b.maxRadius + k * (b.outerRadius - b.maxRadius);
}

/**
 * Lowest allowed camera height for a given distance from the arena axis. The
 * grandstands are solid and rise towards the walls (tier outer edges, from the
 * GLB: T1 r~10 y~0.8, T2 r~14 y~3.5, T3 r~16.6 y~6.7, T4 r~20 y~10.1), so a
 * plain "above the floor" limit lets the camera enter them. Values include
 * ~1.2 m clearance for the seats. The camera slides up this profile when the
 * visitor orbits down, instead of ending up inside the stands.
 */
const MIN_HEIGHT_PROFILE: readonly (readonly [radius: number, minY: number])[] = [
  [0, 1.0],
  [8.5, 1.0],
  [10.5, 2.1],
  [14.2, 4.8],
  [16.7, 7.9],
  [20, 11.3],
  [60, 11.3],
];

export function minCameraHeight(radius: number): number {
  const pts = MIN_HEIGHT_PROFILE;
  if (radius <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (radius <= pts[i][0]) {
      const [r0, y0] = pts[i - 1];
      const [r1, y1] = pts[i];
      return y0 + ((radius - r0) / (r1 - r0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}
