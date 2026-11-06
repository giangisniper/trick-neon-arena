#!/usr/bin/env node
/**
 * Offline geometry audit of the rooftop GLB: finds the geometric causes of view-dependent
 * shimmer. Read-only.  node scripts/audit-arena-geometry.mjs [path.glb]
 *  1. exact duplicate triangles across/within meshes (guaranteed z-fighting)
 *  2. emissive (neon) triangles lying within 2 mm of a coplanar surface of ANOTHER mesh
 *  3. glass structure: panels, thickness, duplicate/overlapping shells, contact with neighbours
 *  4. thin emissive geometry: smallest dimension per neon mesh (sub-pixel risk)
 */
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";

const file = process.argv[2] ?? path.resolve(import.meta.dirname, "../public/models/arena_rooftop.web.glb");
const g = readGlb(file);
const { json } = g;
const matName = (i) => json.materials[i]?.name ?? "";
const isNeon = (m) => /^(Neon_|Screen_|Light_White)/.test(m);
const isGlass = (m) => /^Glass/.test(m);

// ---- collect triangles (non-seat nodes have identity transforms in this asset)
const tris = []; // {mesh, mat, a,b,c, n, cen}
const meshInfo = {};
json.nodes.forEach((node) => {
  if (node.mesh == null || /^(T\d-|ROYAL-)/.test(node.name)) return;
  if (node.translation || node.rotation || node.scale) throw new Error("non-identity transform on " + node.name);
  const me = json.meshes[node.mesh];
  me.primitives.forEach((p) => {
    const pos = readAccessor(g, p.attributes.POSITION);
    const idx = p.indices != null ? readAccessor(g, p.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    const mat = matName(p.material);
    const info = (meshInfo[node.name + "|" + mat] ??= { mesh: node.name, mat, tris: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
    for (let t = 0; t < idx.length; t += 3) {
      const v = [0, 1, 2].map((k) => [pos[3 * idx[t + k]], pos[3 * idx[t + k] + 1], pos[3 * idx[t + k] + 2]]);
      const e1 = v[1].map((x, i) => x - v[0][i]), e2 = v[2].map((x, i) => x - v[0][i]);
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area2 = Math.hypot(...c);
      if (area2 < 1e-9) continue;
      const n = c.map((x) => x / area2);
      tris.push({ mesh: node.name, mat, v, n, cen: [0, 1, 2].map((i) => (v[0][i] + v[1][i] + v[2][i]) / 3) });
      info.tris++;
      v.forEach((p3) => p3.forEach((x, i) => { info.min[i] = Math.min(info.min[i], x); info.max[i] = Math.max(info.max[i], x); }));
    }
  });
});
console.log(`triangles: ${tris.length}, mesh/material groups: ${Object.keys(meshInfo).length}`);

// ---- 1. exact duplicates
const key = (t) => t.v.map((p) => p.map((x) => Math.round(x * 1000)).join(",")).sort().join("|");
const seen = new Map();
const dups = {};
for (const t of tris) {
  const k = key(t);
  if (seen.has(k)) {
    const o = seen.get(k);
    const id = `${o.mesh}[${o.mat}] == ${t.mesh}[${t.mat}]`;
    dups[id] = (dups[id] ?? 0) + 1;
  } else seen.set(k, t);
}
console.log("\n1. exact duplicate triangles (same position, 1 mm):", Object.keys(dups).length ? dups : "none");

// ---- 2. neon coplanar contact with other meshes
const grid = new Map();
const cell = 1.0;
const gk = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
tris.forEach((t, i) => {
  const lo = [0, 1, 2].map((a) => Math.min(...t.v.map((p) => p[a])));
  const hi = [0, 1, 2].map((a) => Math.max(...t.v.map((p) => p[a])));
  for (let x = Math.floor(lo[0] / cell); x <= Math.floor(hi[0] / cell); x++)
    for (let y = Math.floor(lo[1] / cell); y <= Math.floor(hi[1] / cell); y++)
      for (let z = Math.floor(lo[2] / cell); z <= Math.floor(hi[2] / cell); z++) {
        const k = `${x},${y},${z}`;
        (grid.get(k) ?? grid.set(k, []).get(k)).push(i);
      }
});
const inside = (p, t) => {
  const [a, b, c] = t.v;
  const v0 = b.map((x, i) => x - a[i]), v1 = c.map((x, i) => x - a[i]), v2 = p.map((x, i) => x - a[i]);
  const d00 = v0[0] ** 2 + v0[1] ** 2 + v0[2] ** 2, d01 = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2], d11 = v1[0] ** 2 + v1[1] ** 2 + v1[2] ** 2;
  const d20 = v2[0] * v0[0] + v2[1] * v0[1] + v2[2] * v0[2], d21 = v2[0] * v1[0] + v2[1] * v1[1] + v2[2] * v1[2];
  const den = d00 * d11 - d01 * d01;
  if (Math.abs(den) < 1e-12) return false;
  const u = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return u >= -0.01 && w >= -0.01 && u + w <= 1.01;
};
const contacts = {};
const EPS = 0.002;
tris.forEach((t) => {
  if (!isNeon(t.mat) && !isGlass(t.mat)) return;
  const near = grid.get(gk(...t.cen)) ?? [];
  for (const j of near) {
    const o = tris[j];
    if (o.mesh === t.mesh || (isNeon(o.mat) && !isNeon(t.mat))) continue;
    const dot = t.n[0] * o.n[0] + t.n[1] * o.n[1] + t.n[2] * o.n[2];
    if (Math.abs(dot) < 0.98) continue;
    const d = Math.abs((t.cen[0] - o.v[0][0]) * o.n[0] + (t.cen[1] - o.v[0][1]) * o.n[1] + (t.cen[2] - o.v[0][2]) * o.n[2]);
    if (d > EPS || !inside(t.cen, o)) continue;
    const id = `${t.mesh}[${t.mat}] ~ ${o.mesh}[${o.mat}] (${d < 1e-4 ? "coincident" : "<2mm"}${dot < 0 ? ", opposite facing" : ""})`;
    contacts[id] = (contacts[id] ?? 0) + 1;
  }
});
console.log("\n2. neon/glass triangles within 2 mm of a coplanar surface of ANOTHER mesh (z-fight candidates):");
const cl = Object.entries(contacts).sort((a, b) => b[1] - a[1]);
console.log(cl.length ? cl.map(([k, v]) => `   ${String(v).padStart(4)} × ${k}`).join("\n") : "   none");

// ---- 3. glass
console.log("\n3. glass meshes:");
for (const info of Object.values(meshInfo).filter((m) => isGlass(m.mat))) {
  const gt = tris.filter((t) => t.mesh === info.mesh && isGlass(t.mat));
  // panel thickness: pair triangles with opposite normals facing each other
  const dim = info.max.map((x, i) => +(x - info.min[i]).toFixed(3));
  const thick = new Set();
  gt.slice(0, 4000).forEach((t) => {
    for (const o of gt) {
      if (o === t) continue;
      const dot = t.n[0] * o.n[0] + t.n[1] * o.n[1] + t.n[2] * o.n[2];
      if (dot > -0.99) continue;
      const d = Math.abs((t.cen[0] - o.v[0][0]) * o.n[0] + (t.cen[1] - o.v[0][1]) * o.n[1] + (t.cen[2] - o.v[0][2]) * o.n[2]);
      if (d > 1e-4 && d < 0.2 && inside(t.cen.map((x, i) => x - t.n[i] * 0 ), o)) { thick.add(+d.toFixed(4)); break; }
    }
  });
  const norms = {};
  gt.forEach((t) => { const k = t.n.map((x) => Math.round(x * 10) / 10).join(","); norms[k] = (norms[k] ?? 0) + 1; });
  console.log(`   ${info.mesh}: ${info.tris} tris, bbox ${dim.join("×")}, panel thickness(s) ${[...thick].slice(0, 4).join(", ") || "n/a"}, distinct face normals ${Object.keys(norms).length}`);
}

// ---- 4. thin neon
console.log("\n4. neon meshes by smallest dimension (m); <0.08 = sub-pixel beyond ~20 m at 1080p:");
const edge = {};
tris.filter((t) => /^Neon_/.test(t.mat)).forEach((t) => {
  const e = [0, 1, 2].map((k) => Math.hypot(...t.v[k].map((x, i) => x - t.v[(k + 1) % 3][i])));
  const h = (2 * triArea(t)) / Math.max(...e); // triangle "height" over longest edge ≈ strip width
  const s = (edge[t.mesh] ??= []);
  s.push(h);
});
function triArea(t) { const a = t.v[0], b = t.v[1], c = t.v[2]; const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]); return 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); }
const thin = Object.entries(edge).map(([m, hs]) => [m, Math.min(...hs.filter((x) => x > 1e-4)), hs.length]).sort((a, b) => a[1] - b[1]);
thin.forEach(([m, h, n]) => console.log(`   ${m.padEnd(30)} min strip width ${h.toFixed(3)} m (${n} tris)`));
