#!/usr/bin/env node
/**
 * Per-panel audit of the arena glass vs its steel frames (read-only).
 *   node scripts/audit-glass.mjs [glb]
 * Splits each Vetro_* ring mesh into connected panels, each *_Telaio mesh into frame pieces, then reports
 * panel size, frame piece size, which planes touch / overlap, and volumetric interpenetration.
 */
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";

const file = process.argv[2] ?? path.resolve(import.meta.dirname, "../public/models/arena_rooftop.web.glb");
const g = readGlb(file);
const { json } = g;

function components(meshName) {
  const node = json.nodes.find((n) => n.name === meshName);
  const out = [];
  for (const p of json.meshes[node.mesh].primitives) {
    const pos = readAccessor(g, p.attributes.POSITION);
    const idx = readAccessor(g, p.indices);
    const key = (i) => `${Math.round(pos[3 * i] * 1e4)},${Math.round(pos[3 * i + 1] * 1e4)},${Math.round(pos[3 * i + 2] * 1e4)}`;
    const parent = new Map();
    const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = key(idx[t + k]); if (!parent.has(a)) parent.set(a, a); }
    for (let t = 0; t < idx.length; t += 3) { const a = find(key(idx[t])), b = find(key(idx[t + 1])), c = find(key(idx[t + 2])); parent.set(b, a); parent.set(c, a); }
    const comp = new Map();
    for (let t = 0; t < idx.length; t += 3) {
      const r = find(key(idx[t]));
      const c = comp.get(r) ?? { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], tris: 0 };
      for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = pos[3 * idx[t + k] + a]; c.min[a] = Math.min(c.min[a], v); c.max[a] = Math.max(c.max[a], v); }
      c.tris++; comp.set(r, c);
    }
    out.push(...comp.values());
  }
  return out;
}
const f3 = (a) => a.map((x) => x.toFixed(3)).join(", ");
const overlap1 = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

for (const [glass, frame] of [["Vetro_T2", "Vetro_T2_Telaio"], ["Vetro_T3", "Vetro_T3_Telaio"], ["Vetro_T4", "Vetro_T4_Telaio"], ["Vetro_Royal", null]]) {
  const gp = components(glass);
  const fp = frame ? components(frame) : [];
  console.log(`\n=== ${glass}: ${gp.length} panels (${gp[0].tris} tris each) | ${frame ?? "no frame mesh"}: ${fp.length} pieces`);
  const dims = (c) => c.max.map((x, i) => x - c.min[i]);
  console.log("  first panel  min", f3(gp[0].min), " size", f3(dims(gp[0])));
  if (fp[0]) console.log("  first frame  min", f3(fp[0].min), " size", f3(dims(fp[0])));
  let touching = 0, interpen = 0, rel = {};
  for (const p of gp) {
    for (const f of fp) {
      const ov = [0, 1, 2].map((a) => overlap1(p.min[a], p.max[a], f.min[a], f.max[a]));
      if (ov.every((o) => o > -1e-4)) {
        // shared/overlapping AABBs: classify per axis
        const vol = ov.every((o) => o > 1e-4);
        const tag = [0, 1, 2].map((a) => (Math.abs(p.min[a] - f.min[a]) < 1e-4 || Math.abs(p.max[a] - f.max[a]) < 1e-4 || Math.abs(p.max[a] - f.min[a]) < 1e-4 || Math.abs(p.min[a] - f.max[a]) < 1e-4 ? "xyz"[a] : "")).join("");
        const k = (vol ? "VOLUME-OVERLAP" : "touching") + (tag ? ` (coplanar on ${tag})` : "");
        rel[k] = (rel[k] ?? 0) + 1;
        if (vol) interpen++;
        else touching++;
      }
    }
  }
  console.log("  panel↔frame relations:", rel, `| frame pieces interpenetrating glass: ${interpen}, touching only: ${touching}`);
  // clearance between panel and the frame piece nearest in Y (vertical gap)
  if (fp.length) {
    const gaps = gp.map((p) => Math.min(...fp.map((f) => Math.max(f.min[1] - p.max[1], p.min[1] - f.max[1]))));
    console.log("  min vertical gap panel→frame: ", Math.min(...gaps).toFixed(4), "m  max:", Math.max(...gaps).toFixed(4));
  }
}
// what else crosses the glass volume? count vertices of non-glass, non-frame meshes strictly inside a glass panel AABB
const glassAll = ["Vetro_T2", "Vetro_T3", "Vetro_T4", "Vetro_Royal"].flatMap((n) => components(n).map((c) => ({ n, ...c })));
const inside = {};
for (const node of json.nodes) {
  if (node.mesh == null || /^(T\d-|ROYAL-|Vetro)/.test(node.name)) continue;
  for (const p of json.meshes[node.mesh].primitives) {
    const pos = readAccessor(g, p.attributes.POSITION);
    for (let i = 0; i < pos.length; i += 3) for (const c of glassAll) {
      const e = 0.002;
      if (pos[i] > c.min[0] + e && pos[i] < c.max[0] - e && pos[i + 1] > c.min[1] + e && pos[i + 1] < c.max[1] - e && pos[i + 2] > c.min[2] + e && pos[i + 2] < c.max[2] - e) { const k = `${node.name} -> ${c.n}`; inside[k] = (inside[k] ?? 0) + 1; }
    }
  }
}
console.log("\nvertices of other meshes strictly inside a glass panel box:", Object.keys(inside).length ? inside : "none");
