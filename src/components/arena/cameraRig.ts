import * as THREE from "three";
import { ARENA_CAMERA_BOUNDS as B, maxCameraRadius, minCameraHeight } from "@/arena/constants";
import type { Vec3 } from "@/arena/types";

/** Keeps the camera (and orbit target) inside the arena's safe volume. */
export function clampToBounds(position: THREE.Vector3, target: THREE.Vector3): boolean {
  let changed = false;
  // 1. radius limit (depends on height: wider above the roofline)
  const y0 = THREE.MathUtils.clamp(position.y, B.minY, B.maxY);
  const rMax = maxCameraRadius(y0);
  const r = Math.hypot(position.x, position.z);
  if (r > rMax) {
    const k = rMax / r;
    position.x *= k;
    position.z *= k;
    changed = true;
  }
  // 2. height limit: above the floor and above the solid stands at this radius
  const y = THREE.MathUtils.clamp(position.y, Math.max(B.minY, minCameraHeight(Math.min(r, rMax))), B.maxY);
  if (y !== position.y) {
    position.y = y;
    changed = true;
  }
  const tr = Math.hypot(target.x, target.z);
  if (tr > B.target.maxRadius) {
    const k = B.target.maxRadius / tr;
    target.x *= k;
    target.z *= k;
    changed = true;
  }
  const ty = THREE.MathUtils.clamp(target.y, B.target.minY, B.target.maxY);
  if (ty !== target.y) {
    target.y = ty;
    changed = true;
  }
  return changed;
}

export type Flight = {
  from: { pos: Vec3; target: Vec3 };
  to: { pos: Vec3; target: Vec3 };
  duration: number;
  elapsed: number;
};

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Pose along a flight. Position interpolates around the arena axis (angle and
 * radius) with a height lift in the middle, so the camera sweeps over the
 * stands instead of cutting straight through seats and walls (which is what
 * produced flashes of black during preset changes).
 */
export function flightPose(f: Pick<Flight, "from" | "to">, t: number): { pos: Vec3; target: Vec3 } {
  const e = easeInOutCubic(THREE.MathUtils.clamp(t, 0, 1));
  const [fx, fy, fz] = f.from.pos;
  const [tx, ty, tz] = f.to.pos;
  const r0 = Math.hypot(fx, fz);
  const r1 = Math.hypot(tx, tz);
  const a0 = Math.atan2(fz, fx);
  let da = Math.atan2(tz, tx) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  let x: number;
  let z: number;
  if (r0 < 0.5 || r1 < 0.5) {
    x = THREE.MathUtils.lerp(fx, tx, e);
    z = THREE.MathUtils.lerp(fz, tz, e);
  } else {
    const r = THREE.MathUtils.lerp(r0, r1, e);
    const a = a0 + da * e;
    x = Math.cos(a) * r;
    z = Math.sin(a) * r;
  }
  const dist = Math.hypot(tx - fx, ty - fy, tz - fz);
  const lift = Math.min(5, dist * 0.25) * Math.sin(Math.PI * e);
  const y = THREE.MathUtils.lerp(fy, ty, e) + lift;
  const target: Vec3 = [
    THREE.MathUtils.lerp(f.from.target[0], f.to.target[0], e),
    THREE.MathUtils.lerp(f.from.target[1], f.to.target[1], e),
    THREE.MathUtils.lerp(f.from.target[2], f.to.target[2], e),
  ];
  return { pos: [x, y, z], target };
}
