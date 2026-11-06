/**
 * Draft (new) components and geometry checks — shared by the workspace preview and the asset pipeline
 * (scripts/lib/component-edits.mjs), so a draft produces exactly the same geometry in both.
 *
 * A draft is described in SECTOR-LOCAL metres (u away from the pit, t right(+)/left(−), y up) by:
 *   pos  = centre of its bounding box,  rot = yaw/pitch/roll (degrees) about that centre,  size = [u, t, y] extents before rotation.
 * It expands into convex hexahedra ("solids"); each solid = 8 corners [i][j][k] -> index i*4 + j*2 + k (i: u lo/hi, j: t lo/hi, k: y lo/hi).
 */
import { frame, rotateLocal, type Appearance, type Vec3 } from "./editMath.ts";

export type TypeCode = "RG" | "PA" | "CR" | "MV" | "MO" | "PV" | "SC" | "PL" | "CL" | "TR" | "VT" | "CP" | "NE" | "PO" | "SE";
export type DraftKind = "box" | "stairs" | "railing" | "glass" | "neon";
export type Draft = {
  key: string; kind: DraftKind; type: TypeCode; label: string;
  pos: Vec3; rot: Vec3; size: Vec3;
  params: { steps?: number; postSpacing?: number; solid?: boolean };
  material: string; appearance: Appearance; hidden?: boolean;
  /** permanent id, issued only when the draft is approved (scripts/register-additions.mjs) */
  id?: string;
};
export type Solid = { material: string; corners: Vec3[] };

/** Presets of the "Add component" tool. */
export const PRESETS: { id: string; label: string; kind: DraftKind; type: TypeCode; size: Vec3; material: string; params?: Draft["params"]; hint: string }[] = [
  { id: "platform", label: "Platform / floor", kind: "box", type: "PV", size: [2, 3, 0.15], material: "Metal_Panel", hint: "rectangular floor slab" },
  { id: "landing", label: "Landing", kind: "box", type: "PL", size: [1.2, 1.2, 0.15], material: "Metal_Dark", hint: "stair landing slab" },
  { id: "wall", label: "Wall", kind: "box", type: "MV", size: [0.1, 3, 2.5], material: "Metal_Panel", hint: "vertical wall" },
  { id: "slab", label: "Horizontal wall / slab", kind: "box", type: "MO", size: [2, 3, 0.2], material: "Metal_Dark", hint: "horizontal wall (ceiling / soffit)" },
  { id: "parapet", label: "Parapet", kind: "box", type: "PA", size: [0.12, 2, 0.9], material: "Metal_Dark", hint: "low solid parapet" },
  { id: "column", label: "Column", kind: "box", type: "CL", size: [0.4, 0.4, 3], material: "Metal_Mid", hint: "square column" },
  { id: "beam", label: "Beam / support", kind: "box", type: "TR", size: [0.2, 3, 0.25], material: "Metal_Dark", hint: "structural beam" },
  { id: "canopy", label: "Canopy / roof", kind: "box", type: "CP", size: [2, 3, 0.15], material: "Metal_Dark", hint: "roof / canopy slab" },
  { id: "stairs", label: "Stairs", kind: "stairs", type: "SC", size: [2.4, 0.9, 1.2], material: "Stair_Tread_Violet", params: { steps: 6, solid: true }, hint: "run × width × rise, climbing toward +u" },
  { id: "railing", label: "Railing (posts + rails)", kind: "railing", type: "RG", size: [0.05, 2, 1], material: "Metal_Dark", params: { postSpacing: 0.8 }, hint: "length along t, height y" },
  { id: "handrail", label: "Handrail", kind: "box", type: "CR", size: [0.04, 2, 0.04], material: "Rail_Steel", hint: "single steel bar" },
  { id: "glass", label: "Glass panel", kind: "glass", type: "VT", size: [0.014, 1.2, 0.95], material: "Glass_Shield", hint: "thin transparent panel" },
  { id: "neon", label: "Neon strip", kind: "neon", type: "NE", size: [0.02, 1.5, 0.03], material: "Neon_Cyan", hint: "emissive strip" },
];

const corners = (cu: number, ct: number, cy: number, du: number, dt: number, dy: number): Vec3[] => {
  const out: Vec3[] = [];
  for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) out.push([cu + (i ? du : -du) / 2, ct + (j ? dt : -dt) / 2, cy + (k ? dy : -dy) / 2]);
  return out;
};

/** Expands a draft into solids, in OBJECT space (centred at the origin, axes u/t/y, before rotation and translation). */
export function draftSolids(d: Draft): Solid[] {
  const [su, st, sy] = d.size.map((v) => Math.max(v, 0.002)) as Vec3;
  const m = d.material;
  if (d.kind === "stairs") {
    const n = Math.max(1, Math.round(d.params.steps ?? 6)), tread = su / n, riser = sy / n, out: Solid[] = [];
    for (let k = 0; k < n; k++) {
      const top = -sy / 2 + riser * (k + 1), bottom = d.params.solid === false ? top - riser : -sy / 2;
      out.push({ material: m, corners: corners(-su / 2 + tread * (k + 0.5), 0, (top + bottom) / 2, tread, st, top - bottom) });
    }
    return out;
  }
  if (d.kind === "railing") {
    const sq = 0.04, n = Math.max(1, Math.ceil(st / Math.max(d.params.postSpacing ?? 0.8, 0.2))), out: Solid[] = [];
    for (let i = 0; i <= n; i++) { const t = -st / 2 + sq / 2 + ((st - sq) * i) / n; out.push({ material: m, corners: corners(0, t, 0, Math.max(su, sq), sq, sy) }); }
    for (const y of [sy / 2 - 0.02, 0.5 * sy - sy / 2]) out.push({ material: "Rail_Steel", corners: corners(0, 0, y, Math.max(su, sq), st, 0.035) });
    return out;
  }
  return [{ material: m, corners: corners(0, 0, 0, su, st, sy) }];
}

/** Draft -> solids in SECTOR-LOCAL coordinates (rotation about the centre, then translation). */
export function draftSolidsLocal(d: Draft): Solid[] {
  return draftSolids(d).map((s) => ({ material: s.material, corners: s.corners.map((c) => { const r = rotateLocal(c, d.rot); return [r[0] + d.pos[0], r[1] + d.pos[1], r[2] + d.pos[2]] as Vec3; }) }));
}
export const solidsToWorld = (solids: Solid[], angleDeg: number): Solid[] => {
  const f = frame(angleDeg);
  return solids.map((s) => ({ material: s.material, corners: s.corners.map((c) => f.toWorld(c[0], c[1], c[2])) }));
};

const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]; // quads of the corner indices (i*4+j*2+k)
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** 36 world positions (12 triangles, 24 unique-per-face vertices expanded) with outward winding, plus matching flat normals. */
export function solidTriangles(s: Solid): { pos: number[]; nor: number[] } {
  const c = s.corners, ctr: Vec3 = [0, 0, 0];
  for (const p of c) { ctr[0] += p[0] / 8; ctr[1] += p[1] / 8; ctr[2] += p[2] / 8; }
  const pos: number[] = [], nor: number[] = [];
  for (const f of FACES) {
    let q = f.map((i) => c[i]);
    let n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
    const fc: Vec3 = [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4];
    if (dot(n, sub(fc, ctr)) < 0) { q = [q[0], q[3], q[2], q[1]]; n = cross(sub(q[1], q[0]), sub(q[2], q[0])); }
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); nor.push(n[0] / len, n[1] / len, n[2] / len); }
  }
  return { pos, nor };
}

/**
 * Re-orients the triangles of ONE convex block (36 positions = 12 triangles) so that every face winds outward.
 * The source GLB marks the stand blocks single-sided although many of their faces wind inward; three.js culls those faces
 * from outside, which makes components look see-through or vanish from some angles. Fixing the winding per face is a
 * geometry correction (no DoubleSide).  Returns the number of triangles flipped.
 */
export function orientBlockOutward(pos: Float32Array | number[], offset = 0): number {
  const ctr = [0, 0, 0];
  for (let i = 0; i < 36; i++) for (let a = 0; a < 3; a++) ctr[a] += pos[offset + 3 * i + a] / 36;
  let flipped = 0;
  for (let t = 0; t < 12; t++) {
    const o = offset + 9 * t;
    const A: Vec3 = [pos[o], pos[o + 1], pos[o + 2]], B: Vec3 = [pos[o + 3], pos[o + 4], pos[o + 5]], C: Vec3 = [pos[o + 6], pos[o + 7], pos[o + 8]];
    const n = cross(sub(B, A), sub(C, A)), f: Vec3 = [(A[0] + B[0] + C[0]) / 3 - ctr[0], (A[1] + B[1] + C[1]) / 3 - ctr[1], (A[2] + B[2] + C[2]) / 3 - ctr[2]];
    if (dot(n, f) < 0) { for (let a = 0; a < 3; a++) { const tmp = pos[o + 3 + a]; pos[o + 3 + a] = pos[o + 6 + a]; pos[o + 6 + a] = tmp; } flipped++; }
  }
  return flipped;
}

// ------------------------------------------------------------------------------------------------ geometry checks
export type CheckSolid = { owner: string; tris: Vec3[][]; samples: Vec3[]; lo: Vec3; hi: Vec3 };
/** Builds the check structure of a set of world-space triangles (outward wound, 3 vertices each). */
export function checkSolidFromPositions(owner: string, pos: ArrayLike<number>): CheckSolid {
  const tris: Vec3[][] = []; const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 9) {
    const t: Vec3[] = [[pos[i], pos[i + 1], pos[i + 2]], [pos[i + 3], pos[i + 4], pos[i + 5]], [pos[i + 6], pos[i + 7], pos[i + 8]]];
    tris.push(t); for (const p of t) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
  }
  const samples: Vec3[] = [];
  for (const [a, b, c] of tris) { const N = 3; for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) { const u = i / N, v = j / N, w = 1 - u - v; samples.push([a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]); } }
  return { owner, tris, samples, lo, hi };
}
const triNormal = (t: Vec3[]): Vec3 => { const n = cross(sub(t[1], t[0]), sub(t[2], t[0])); const l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
/** depth (>0 inside) of a point in a convex solid whose triangles wind outward */
function depthIn(s: CheckSolid, p: Vec3): number {
  let d = Infinity;
  for (const t of s.tris) { const n = triNormal(t); d = Math.min(d, -dot(sub(p, t[0]), n)); if (d < 0) return d; }
  return d;
}
export type Warning = { level: "error" | "warn" | "info"; code: "intersect" | "seat" | "floating" | "coplanar" | "gap" | "outside" | "degenerate"; text: string; other?: string };

/**
 * Intersection and alignment warnings of one draft/edited component (`a`, several solids merged by the caller) against the others.
 * Thresholds: penetration up to 2 cm is the declared anchoring depth used by the pipeline; deeper = intersection.
 */
export function checkAgainst(a: CheckSolid[], others: CheckSolid[], opts: { seatOwners?: Set<string>; microBox?: { lo: Vec3; hi: Vec3 } } = {}): Warning[] {
  const out: Warning[] = []; const pen = new Map<string, number>(); let touching = false; const near = new Map<string, number>(); const gap = new Map<string, number>();
  for (const o of others) {
    const isSeat = opts.seatOwners?.has(o.owner);
    for (const s of a) {
      if ([0, 1, 2].some((i) => s.lo[i] > o.hi[i] + 0.01 || o.lo[i] > s.hi[i] + 0.01)) continue;
      let d = -Infinity;
      for (const p of s.samples) d = Math.max(d, Math.min(depthIn(o, p), 9));
      for (const p of o.samples) d = Math.max(d, Math.min(depthIn(s, p), 9));
      if (d > -0.005) touching = true;
      const lim = isSeat ? 0.04 : 0.02; // seat boxes are bounding boxes: more tolerance
      if (d > lim) pen.set(o.owner, Math.max(pen.get(o.owner) ?? 0, d));
      // coplanar / nearly flush faces
      for (const t of s.tris) {
        const n = triNormal(t);
        for (const u of o.tris) {
          const m = triNormal(u), c = dot(n, m);
          if (Math.abs(c) < 0.9995) continue;
          const dist = Math.abs(dot(sub(u[0], t[0]), n));
          if (dist > 0.006) continue;
          const mid: Vec3 = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
          if (!pointInTri(mid, u, 0.02)) continue;
          if (c > 0) { if (dist < 0.006) near.set(o.owner, Math.min(near.get(o.owner) ?? 1, dist)); } else if (dist > 0.0002) gap.set(o.owner, Math.min(gap.get(o.owner) ?? 1, dist));
        }
      }
    }
  }
  for (const [id, d] of pen) out.push({ level: opts.seatOwners?.has(id) ? "warn" : "error", code: opts.seatOwners?.has(id) ? "seat" : "intersect", other: id, text: opts.seatOwners?.has(id) ? `may intersect seat ${id} (bounding box, ${(d * 100).toFixed(0)} cm deep)` : `intersects ${id} by ${(d * 100).toFixed(1)} cm` });
  for (const [id, d] of near) out.push({ level: "warn", code: "coplanar", other: id, text: `face ${d < 0.0002 ? "coplanar with" : `only ${(d * 1000).toFixed(1)} mm from`} a face of ${id}: z-fighting risk — move it ≥ 2 cm into it or clear of it` });
  for (const [id, d] of gap) if (!pen.has(id)) out.push({ level: "info", code: "gap", other: id, text: `${(d * 1000).toFixed(1)} mm gap to ${id} — snap flush or overlap by 2 cm` });
  if (!touching && others.length) out.push({ level: "warn", code: "floating", text: "not touching any other component (floating)" });
  if (opts.microBox) {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const s of a) for (const i of [0, 1, 2]) { lo[i] = Math.min(lo[i], s.lo[i]); hi[i] = Math.max(hi[i], s.hi[i]); }
    if ([0, 1, 2].some((i) => lo[i] < opts.microBox!.lo[i] - 0.05 || hi[i] > opts.microBox!.hi[i] + 0.05)) out.push({ level: "info", code: "outside", text: "extends beyond the envelope of this microsector (it would cross a boundary: needs approval)" });
  }
  return out;
}
function pointInTri(p: Vec3, t: Vec3[], tol: number): boolean {
  const v0 = sub(t[2], t[0]), v1 = sub(t[1], t[0]), v2 = sub(p, t[0]);
  const d00 = dot(v0, v0), d01 = dot(v0, v1), d02 = dot(v0, v2), d11 = dot(v1, v1), d12 = dot(v1, v2);
  const den = d00 * d11 - d01 * d01; if (Math.abs(den) < 1e-12) return false;
  const u = (d11 * d02 - d01 * d12) / den, v = (d00 * d12 - d01 * d02) / den;
  return u >= -tol && v >= -tol && u + v <= 1 + tol;
}
