/**
 * Component edit mathematics — the SINGLE source of truth used by
 *   - the workspace preview (src/components/workspace), and
 *   - the asset pipeline (scripts/lib/component-edits.mjs, imported with Node's type stripping),
 * so what is previewed is exactly what the pipeline produces.
 *
 * Pure functions, no dependencies. Coordinates are SECTOR-LOCAL metres, as seen from the pit looking outward at the stand:
 *   u = away from the pit (back), t = right (+) / left (−), y = up.
 * World = (u·cosA − t·sinA, y, u·sinA + t·cosA) with A the sector axis angle (45° for C45).
 *
 * An edit is applied to the component as ONE rigid group, in this fixed order:  resize → rotate → translate.
 */
export type Vec3 = [number, number, number];
export type Anchor = "centre" | "bottom" | "top" | "left" | "right" | "front" | "back";
export type Box = { lo: Vec3; hi: Vec3 };

export type EditOp =
  | { op: "translate"; u?: number; t?: number; y?: number }
  | { op: "rotate"; yawDeg?: number; pitchDeg?: number; rollDeg?: number }
  | { op: "resize"; du?: number | null; dt?: number | null; dy?: number | null; mode?: "delta" | "absolute"; anchor?: Anchor }
  | { op: "appearance"; color?: string; emissive?: string; emissiveIntensity?: number; opacity?: number; roughness?: number; metalness?: number }
  | { op: "material"; name: string }
  | { op: "hide" };

export type Appearance = { color?: string; emissive?: string; emissiveIntensity?: number; opacity?: number; roughness?: number; metalness?: number };
export type EditState = {
  translate: Vec3;
  /** yaw (about y, +u toward +t), pitch (about the t axis, lifts the +u side), roll (about the u axis, lifts the +t side), degrees */
  rotate: Vec3;
  resize: { du: number | null; dt: number | null; dy: number | null; mode: "delta" | "absolute"; anchor: Anchor };
  appearance: Appearance;
  material: string | null;
  hidden: boolean;
};

export const emptyState = (): EditState => ({
  translate: [0, 0, 0], rotate: [0, 0, 0], resize: { du: null, dt: null, dy: null, mode: "delta", anchor: "centre" }, appearance: {}, material: null, hidden: false,
});
export const cloneState = (s: EditState): EditState => JSON.parse(JSON.stringify(s));

/** Folds an ordered op list into one state (later ops of the same kind replace earlier ones). */
export function stateFromOps(ops: EditOp[]): EditState {
  const s = emptyState();
  for (const o of ops) {
    if (o.op === "translate") s.translate = [o.u ?? 0, o.t ?? 0, o.y ?? 0];
    else if (o.op === "rotate") s.rotate = [o.yawDeg ?? 0, o.pitchDeg ?? 0, o.rollDeg ?? 0];
    else if (o.op === "resize") s.resize = { du: o.du ?? null, dt: o.dt ?? null, dy: o.dy ?? null, mode: o.mode ?? "delta", anchor: o.anchor ?? "centre" };
    else if (o.op === "appearance") { const { op: _op, ...rest } = o; void _op; s.appearance = { ...s.appearance, ...rest }; }
    else if (o.op === "material") s.material = o.name;
    else if (o.op === "hide") s.hidden = true;
  }
  return s;
}
const nz = (v: number) => Math.abs(v) > 1e-9;
export function opsFromState(s: EditState): EditOp[] {
  const ops: EditOp[] = [];
  const r = s.resize;
  if (r.du !== null || r.dt !== null || r.dy !== null) ops.push({ op: "resize", du: r.du, dt: r.dt, dy: r.dy, mode: r.mode, anchor: r.anchor });
  if (s.rotate.some(nz)) ops.push({ op: "rotate", yawDeg: s.rotate[0], pitchDeg: s.rotate[1], rollDeg: s.rotate[2] });
  if (s.translate.some(nz)) ops.push({ op: "translate", u: s.translate[0], t: s.translate[1], y: s.translate[2] });
  if (s.material) ops.push({ op: "material", name: s.material });
  if (Object.keys(s.appearance).length) ops.push({ op: "appearance", ...s.appearance });
  if (s.hidden) ops.push({ op: "hide" });
  return ops;
}
export const isGeometryIdentity = (s: EditState) => !s.translate.some(nz) && !s.rotate.some(nz) && s.resize.du === null && s.resize.dt === null && s.resize.dy === null;
export const isIdentity = (s: EditState) => isGeometryIdentity(s) && !s.material && !Object.keys(s.appearance).length && !s.hidden;

export const frame = (angleDeg: number) => {
  const a = (angleDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    toLocal: (x: number, y: number, z: number): Vec3 => [x * c + z * s, -x * s + z * c, y],
    toWorld: (u: number, t: number, y: number): Vec3 => [u * c - t * s, y, u * s + t * c],
  };
};

/** Rotates a sector-local vector by yaw / pitch / roll (degrees): yaw about y (+u toward +t), pitch lifts the +u side, roll lifts the +t side. */
export function rotateLocal(v: Vec3, rotDeg: Vec3): Vec3 {
  const [yaw, pitch, roll] = rotDeg.map((d) => (d * Math.PI) / 180);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  let [u, t, y] = v;
  [u, t] = [u * cy - t * sy, u * sy + t * cy];
  [u, y] = [u * cp - y * sp, u * sp + y * cp];
  [t, y] = [t * cr - y * sr, t * sr + y * cr];
  return [u, t, y];
}

/** Bounding box (sector-local) of world-space xyz triplets. */
export function localBox(world: ArrayLike<number>, angleDeg: number): Box {
  const f = frame(angleDeg), lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < world.length; i += 3) { const p = f.toLocal(world[i], world[i + 1], world[i + 2]); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } }
  return { lo, hi };
}

/** New dimensions of the box after the resize of a state. */
export function resizedDims(box: Box, s: EditState): Vec3 {
  const d: Vec3 = [box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2]];
  const r = [s.resize.du, s.resize.dt, s.resize.dy];
  return d.map((v, i) => (r[i] === null ? v : s.resize.mode === "absolute" ? Math.max(r[i]!, 0.001) : Math.max(v + r[i]!, 0.001))) as Vec3;
}

function anchorPoint(box: Box, anchor: Anchor): Vec3 {
  const m: Vec3 = [(box.lo[0] + box.hi[0]) / 2, (box.lo[1] + box.hi[1]) / 2, (box.lo[2] + box.hi[2]) / 2];
  if (anchor === "bottom") m[2] = box.lo[2]; else if (anchor === "top") m[2] = box.hi[2];
  else if (anchor === "left") m[1] = box.lo[1]; else if (anchor === "right") m[1] = box.hi[1];
  else if (anchor === "front") m[0] = box.lo[0]; else if (anchor === "back") m[0] = box.hi[0];
  return m;
}

/**
 * Applies a state to world-space xyz triplets of ONE component (all its blocks together).
 * `base` is the local box of that geometry BEFORE the edit; the result is a new Float32Array (same length).
 */
export function transformWorldPoints(world: ArrayLike<number>, angleDeg: number, base: Box, s: EditState): Float32Array {
  const f = frame(angleDeg), out = new Float32Array(world.length);
  const dims0: Vec3 = [base.hi[0] - base.lo[0], base.hi[1] - base.lo[1], base.hi[2] - base.lo[2]];
  const dims1 = resizedDims(base, s);
  const k: Vec3 = [dims0[0] > 1e-6 ? dims1[0] / dims0[0] : 1, dims0[1] > 1e-6 ? dims1[1] / dims0[1] : 1, dims0[2] > 1e-6 ? dims1[2] / dims0[2] : 1];
  const A = anchorPoint(base, s.resize.anchor);
  const c0: Vec3 = [(base.lo[0] + base.hi[0]) / 2, (base.lo[1] + base.hi[1]) / 2, (base.lo[2] + base.hi[2]) / 2];
  const c1: Vec3 = [A[0] + (c0[0] - A[0]) * k[0], A[1] + (c0[1] - A[1]) * k[1], A[2] + (c0[2] - A[2]) * k[2]];
  const rotate = (v: Vec3): Vec3 => rotateLocal(v, s.rotate);
  for (let i = 0; i < world.length; i += 3) {
    const p = f.toLocal(world[i], world[i + 1], world[i + 2]);
    const q: Vec3 = [A[0] + (p[0] - A[0]) * k[0], A[1] + (p[1] - A[1]) * k[1], A[2] + (p[2] - A[2]) * k[2]];
    const r = rotate([q[0] - c1[0], q[1] - c1[1], q[2] - c1[2]]);
    const w = f.toWorld(c1[0] + r[0] + s.translate[0], c1[1] + r[1] + s.translate[1], c1[2] + r[2] + s.translate[2]);
    out[i] = w[0]; out[i + 1] = w[1]; out[i + 2] = w[2];
  }
  return out;
}

/** One-line human description of a state. */
export function describeState(s: EditState): string {
  const parts: string[] = [];
  const r = s.resize;
  if (r.du !== null || r.dt !== null || r.dy !== null) parts.push(`resize ${r.mode} u ${r.du ?? "—"} · t ${r.dt ?? "—"} · y ${r.dy ?? "—"} (anchor ${r.anchor})`);
  if (s.rotate.some(nz)) parts.push(`rotate yaw ${s.rotate[0]}° pitch ${s.rotate[1]}° roll ${s.rotate[2]}°`);
  if (s.translate.some(nz)) parts.push(`move u ${s.translate[0]} · t ${s.translate[1]} · y ${s.translate[2]} m`);
  if (s.material) parts.push(`material ${s.material}`);
  if (Object.keys(s.appearance).length) parts.push(`appearance ${JSON.stringify(s.appearance)}`);
  if (s.hidden) parts.push("hidden");
  return parts.join(" · ") || "no change";
}
