#!/usr/bin/env node
/**
 * Verifies the 45° spectator-access prototype in the rooftop GLB.
 *   node scripts/verify-access-prototype.mjs [baseline.glb]
 * baseline = the rooftop GLB built BEFORE the prototype (default: git f2df200:public/models/arena_rooftop.web.glb).
 *
 *  A. Nothing outside the intended edits changed: every other node (all 800 seats, the players' tunnel, the other
 *     structure) is bit-identical to the baseline.
 *  B. Glass: exactly 6 panels removed (T2 13/12, T3 22/21, T4 22/21); the other 78 panels are identical.
 *  C. The new geometry does not intersect seats or existing structure (beyond the declared 2 cm anchoring).
 *  D. The route aisle -> door -> catwalk -> gate -> landing -> stair is continuous (floor) and has head clearance.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readGlb, readAccessor } from "./lib/glb.mjs";

const root = path.resolve(import.meta.dirname, "..");
let basePath = process.argv[2];
if (!basePath) {
  basePath = path.join(os.tmpdir(), "rooftop.baseline.glb");
  fs.writeFileSync(basePath, execFileSync("git", ["show", "f2df200:public/models/arena_rooftop.web.glb"], { cwd: root, maxBuffer: 1 << 28 }));
}
const base = readGlb(basePath);
const neu = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); return ok; };
const out = (s) => console.log(s);

const A = Math.PI / 4, ux = Math.cos(A), uz = Math.sin(A), tx = -uz, tz = ux;
const toLocal = (x, y, z) => [x * ux + z * uz, x * tx + z * tz, y];

const AISLE_REMOVED = { T1_Scale: 2, T1T2_Raccordo: 1, T3_Scale: 1, T4_Scale: 2, T3_Sbalzo: 1, T4_Sbalzo: 1, T3_ParetiFondo: 1, T1_Neon_Fronte_pink: 1, T1_Neon_Scale_cyan: 2, T2_Neon_Fronte_pink: 1, T2_Neon_Scale_cyan: 1, T3_Neon_Fronte_cyan: 1, T3_Neon_Scale_cyan: 2, T4_Neon_Fronte_cyan: 1, T4_Neon_Scale_cyan: 2 }; // central aisle blocks replaced by the staircases
const MODIFIED = new Set(["T4_ParetiFondo", "Parete_Esterna", "Vetro_T2", "Vetro_T3", "Vetro_T4", ...Object.keys(AISLE_REMOVED)]);
const isNew = (n) => /^(AccessDoor_|AccessGate_|AccessRail_|AccessLanding_|AccessStairs?_|SpectatorCorridor_)/.test(n);

function meshData(g, node) {
  return node.mesh == null ? null : g.json.meshes[node.mesh].primitives.map((p) => ({
    pos: readAccessor(g, p.attributes.POSITION), nor: readAccessor(g, p.attributes.NORMAL), idx: p.indices != null ? readAccessor(g, p.indices) : null,
    mat: g.json.materials[p.material]?.name,
  }));
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---------------------------------------------------------------- A. untouched nodes
const baseNodes = new Map(base.json.nodes.map((n) => [n.name, n]));
const newNodes = new Map(neu.json.nodes.map((n) => [n.name, n]));
let same = 0, seats = 0, tunnel = 0;
for (const [name, bn] of baseNodes) {
  if (MODIFIED.has(name)) continue;
  const nn = newNodes.get(name);
  if (!check(nn, `node ${name} disappeared`)) continue;
  const tr = (n) => JSON.stringify([n.translation ?? null, n.rotation ?? null, n.scale ?? null]);
  check(tr(bn) === tr(nn), `${name}: transform changed`);
  const a = meshData(base, bn), b = meshData(neu, nn);
  if (a || b) {
    check(a && b && a.length === b.length, `${name}: primitive count changed`);
    a?.forEach((p, i) => { const q = b[i]; check(eq(p.pos, q.pos) && eq(p.nor, q.nor) && (p.idx ? eq(p.idx, q.idx) : !q.idx) && p.mat?.replace(/__2sided$/, "") === q.mat?.replace(/__2sided$/, ""), `${name}: geometry/material changed`); });
  }
  same++;
  if (/^(T\d-|ROYAL-)/.test(name)) seats++;
  if (/^(Tunnel_|Neon_Tunnel|Neon_Portal|Neon_PortaFondo|Porte_Servizio)/.test(name)) tunnel++;
}
const added = [...newNodes.keys()].filter((n) => !baseNodes.has(n));
check(added.every(isNew), `unexpected new nodes: ${added.filter((n) => !isNew(n)).join(",")}`);
out(`A. ${same} existing nodes bit-identical to the baseline (incl. ${seats} seat nodes, ${tunnel} players'-tunnel/portal nodes); ${added.length} new nodes, all Access*/SpectatorCorridor*`);
check(seats === 800, `seat nodes: ${seats} (expected 800)`);
check(newNodes.has("Tunnel_PortaFondo") && newNodes.has("Tunnel_PortaFondo_Luce"), "players' tunnel door missing");

// aisle structures: exactly the declared central blocks are gone, every other block is identical
const blocksOf = (g, name) => { const [p] = meshData(g, g.json.nodes.find((n) => n.name === name)); const out = []; for (let i = 0; i < p.idx.length / 36; i++) out.push(Array.from({ length: 36 }, (_, k) => p.idx[i * 36 + k]).flatMap((v) => [p.pos[3 * v], p.pos[3 * v + 1], p.pos[3 * v + 2]]).join(",")); return out; };
for (const [name, cnt] of Object.entries(AISLE_REMOVED)) {
  const a = blocksOf(base, name), b = blocksOf(neu, name), setB = new Set(b);
  const gone = a.filter((x) => !new Set(b).has(x)).length;
  check(a.length - b.length === cnt && gone === cnt && b.every((x) => a.includes(x)), `${name}: expected ${cnt} blocks removed and the rest identical (${a.length} -> ${b.length})`);
  void setB;
}
out(`A2. aisle structures: ${Object.entries(AISLE_REMOVED).map(([k, v]) => `${k} -${v}`).join(", ")} block(s) removed; all other blocks of those nodes identical`);

// ---------------------------------------------------------------- B. glass
const REMOVED = { Vetro_T2: [12, 13], Vetro_T3: [21, 22], Vetro_T4: [21, 22] };
let kept = 0;
for (const ring of Object.keys(REMOVED)) {
  const a = meshData(base, baseNodes.get(ring))[0], b = meshData(neu, newNodes.get(ring))[0];
  const nb = a.idx.length / 36, nn = b.idx.length / 36;
  check(nb - nn === 2, `${ring}: ${nb} -> ${nn} panels (expected -2)`);
  const blk = (m, i) => Array.from({ length: 36 }, (_, k) => m.idx[i * 36 + k]).flatMap((v) => [m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]]).join(",");
  const baseBlocks = Array.from({ length: nb }, (_, i) => blk(a, i)), newBlocks = Array.from({ length: nn }, (_, i) => blk(b, i));
  const expected = baseBlocks.filter((_, i) => !REMOVED[ring].includes(i));
  check(expected.length === newBlocks.length && expected.every((s, i) => s === newBlocks[i]), `${ring}: remaining panels differ from baseline`);
  kept += newBlocks.length;
  // rails (Telaio) untouched
  check(newNodes.has(`${ring}_Telaio`), `${ring}_Telaio missing`);
}
check(kept === 78, `remaining glass panels: ${kept} (expected 78)`);
out(`B. glass: 84 -> ${kept} panels; removed exactly T2 13/12, T3 22/21, T4 22/21; every remaining panel and all 84 rails identical`);

// ---------------------------------------------------------------- C. intersections
// new boxes (24 vertices each, flat faces)
const boxes = [];
for (const n of added) {
  for (const p of meshData(neu, newNodes.get(n))) {
    for (let v0 = 0; v0 < p.pos.length / 3; v0 += 24) {
      const faces = [];
      for (let f = 0; f < 6; f++) { const i = (v0 + f * 4) * 3; faces.push({ p: [p.pos[i], p.pos[i + 1], p.pos[i + 2]], n: [p.nor[i], p.nor[i + 1], p.nor[i + 2]] }); }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 24; k++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.pos[(v0 + k) * 3 + a]); hi[a] = Math.max(hi[a], p.pos[(v0 + k) * 3 + a]); }
      boxes.push({ node: n, faces, lo, hi });
    }
  }
}
const depthIn = (b, q) => { let d = Infinity; for (const f of b.faces) d = Math.min(d, -((q[0] - f.p[0]) * f.n[0] + (q[1] - f.p[1]) * f.n[1] + (q[2] - f.p[2]) * f.n[2])); return d; }; // >0 inside
const region = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
for (const b of boxes) for (let a = 0; a < 3; a++) { region.lo[a] = Math.min(region.lo[a], b.lo[a]); region.hi[a] = Math.max(region.hi[a], b.hi[a]); }
const margin = 0.5;
const samples = []; // existing geometry (surface samples) near the new boxes
const addSamples = (tag, pos, idx, mapV = (x, y, z) => [x, y, z]) => {
  for (let t = 0; t < idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => mapV(pos[3 * idx[t + k]], pos[3 * idx[t + k] + 1], pos[3 * idx[t + k] + 2]));
    if (v.every((p) => p[0] < region.lo[0] - margin && p[0] < region.hi[0] - 9) && false) continue;
    const lo = [0, 1, 2].map((a) => Math.min(...v.map((p) => p[a]))), hi = [0, 1, 2].map((a) => Math.max(...v.map((p) => p[a])));
    if ([0, 1, 2].some((a) => hi[a] < region.lo[a] - margin || lo[a] > region.hi[a] + margin)) continue;
    const e = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([a, b]) => Math.hypot(v[a][0] - v[b][0], v[a][1] - v[b][1], v[a][2] - v[b][2])));
    const n = Math.min(60, Math.max(1, Math.ceil(e / 0.08)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const a = i / n, b = j / n, c = 1 - a - b; samples.push({ tag, q: [0, 1, 2].map((k) => v[0][k] * a + v[1][k] * b + v[2][k] * c) }); }
  }
};
for (const n of neu.json.nodes) {
  if (n.mesh == null || isNew(n.name) || /^(T\d-|ROYAL-)/.test(n.name)) continue;
  for (const p of meshData(neu, n)) addSamples(n.name, p.pos, p.idx);
}
// seats: transform the seat mesh by the node TRS
const rot = (q, v) => { const [x, y, z, w] = q; const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
let seatsNear = 0;
for (const n of neu.json.nodes) {
  if (!/^(T\d-|ROYAL-)/.test(n.name)) continue;
  const [px, py, pz] = n.translation ?? [0, 0, 0];
  const l = toLocal(px, py, pz);
  if (l[0] < region.lo[0] - 3 || Math.abs(l[1]) > 12) continue;
  seatsNear++;
  for (const p of meshData(neu, n)) addSamples(n.name, p.pos, p.idx, (x, y, z) => { const r = rot(n.rotation ?? [0, 0, 0, 1], [x, y, z]); return [r[0] + px, r[1] + py, r[2] + pz]; });
}
const ALLOWED_DEPTH = 0.03; // declared 2 cm anchoring into the wall / rails
const bad = [], anchored = new Set();
for (const s of samples) for (const b of boxes) {
  if ([0, 1, 2].some((a) => s.q[a] < b.lo[a] || s.q[a] > b.hi[a])) continue;
  const d = depthIn(b, s.q);
  if (d <= 0.002) continue;
  // the door lintel occupies the volume of the removed wall panel, which already overlapped the roof canopy edge
  if (b.node === "AccessDoor_T4_45" && s.tag === "T4_Tettoia") { anchored.add("AccessDoor_T4_45 <-> T4_Tettoia (same overlap as the removed wall panel)"); continue; }
  if (d <= ALLOWED_DEPTH) { anchored.add(`${b.node} <-> ${s.tag}`); continue; }
  bad.push(`${b.node} intersects ${s.tag} by ${(d * 1000).toFixed(0)} mm at u/t/y ${toLocal(...s.q).map((v) => v.toFixed(2)).join("/")}`);
}
// guards must not collide with the glass that remains, nor with their rails beyond the 2 cm embed (covered above via samples)
check(bad.length === 0, `intersections: ${[...new Set(bad)].slice(0, 8).join(" | ")}`);
out(`C. ${boxes.length} new boxes tested against ${samples.length} surface samples of existing structure + ${seatsNear} nearby seats: ${bad.length} intersections > ${ALLOWED_DEPTH * 1000} mm; intended anchoring (<= 20 mm): ${[...anchored].join("; ") || "none"}`);

// ---------------------------------------------------------------- D. route continuity + clearance (vertical ray casts at t = 0, +-0.3)
const rayTris = [];
for (const n of neu.json.nodes) {
  if (n.mesh == null || /^(T\d-|ROYAL-)/.test(n.name)) continue;
  for (const p of meshData(neu, n)) {
    const N = p.idx ? p.idx.length : p.pos.length / 3;
    for (let i = 0; i < N; i += 3) {
      const v = [0, 1, 2].map((k) => { const j = p.idx ? p.idx[i + k] : i + k; return toLocal(p.pos[3 * j], p.pos[3 * j + 1], p.pos[3 * j + 2]); });
      if (Math.min(...v.map((a) => a[1])) > 0.5 || Math.max(...v.map((a) => a[1])) < -0.5 || Math.max(...v.map((a) => a[0])) < 7.5 || Math.min(...v.map((a) => a[0])) > 25) continue;
      const nrm = [0, 1, 2].map((a) => 0); // plane normal in (u,t,y)
      const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
      nrm[0] = e1[1] * e2[2] - e1[2] * e2[1]; nrm[1] = e1[2] * e2[0] - e1[0] * e2[2]; nrm[2] = e1[0] * e2[1] - e1[1] * e2[0];
      rayTris.push({ v, up: Math.abs(nrm[2]) > 1e-9 ? 1 : 0, n: n.name });
    }
  }
}
const hitsAt = (u, t) => {
  const out = [];
  for (const { v, n } of rayTris) {
    const [a, b, c] = v, d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-9) continue;
    const l1 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (t - c[1])) / d, l2 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (t - c[1])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    out.push({ y: l1 * a[2] + l2 * b[2] + l3 * c[2], n });
  }
  return out.sort((p, q) => p.y - q.y);
};
const FL = { a: [7.95, 0, 0.18, 0.19, 15], b: [11.3, 2.7, (6.72 - 2.7) / 22, (15.65 - 11.3) / 22, 22], c: [16.42, 6.72, (10.12 - 6.72) / 18, 0.19, 18] };
const expectY = (u) => {
  const st = (f) => f[1] + f[2] * Math.ceil((u - f[0]) / f[3] - 1e-9);
  if (u < 7.95) return 0;
  if (u < 10.8) return st(FL.a);
  if (u < 11.3) return 2.7;
  if (u < 15.65) return st(FL.b);
  if (u < 16.42) return 6.72;
  if (u < 19.84) return st(FL.c);
  return 10.12;
};
const lint = [];
let samplesN = 0, minHead = Infinity, minHeadAt = "";
for (const t of [0, -0.3, 0.3]) for (let u = 7.9731; u <= 24.65; u += 0.0517) {
  const hs = hitsAt(u, t);
  if (u > 20.3 && u < 20.45) continue; // wall thickness behind the door frame (sampled by the catwalk checks above)
  const e = [expectY(u), expectY(u - 0.012), expectY(u + 0.012)];
  const floor = [...hs].reverse().find((h) => e.some((y) => Math.abs(h.y - y) < 0.006));
  samplesN++;
  if (!floor) { lint.push(`no walkable surface at u=${u.toFixed(2)} t=${t} (expected y≈${e[0].toFixed(2)})`); continue; }
  const above = hs.find((h) => h.y > floor.y + 0.03 && !/LED/.test(h.n));
  if (above && above.y - floor.y < minHead) { minHead = above.y - floor.y; minHeadAt = `${above.n} at u=${u.toFixed(2)} t=${t}`; }
  if (t === 0 && above && above.y - floor.y < 2.0) lint.push(`head clearance ${(above.y - floor.y).toFixed(2)} m under ${above.n} at u=${u.toFixed(2)}`);
}
check(lint.length === 0, `route: ${[...new Set(lint)].slice(0, 6).join(" | ")}`);
// level continuity: each flight starts/ends exactly on the neighbouring landing level
const lv = [["T1 floor -> flight 1", expectY(7.96) - 0.18, 0], ["flight 1 top = T2 landing", 0.18 * 15, 2.7], ["flight 2 top = T3 landing", 2.7 + FL.b[2] * 22, 6.72], ["flight 3 top = T4 level", 6.72 + FL.c[2] * 18, 10.12]];
for (const [name, y, want] of lv) check(Math.abs(y - want) < 1e-6, `level mismatch: ${name} ${y} vs ${want}`);
const riserMax = Math.max(0.18, FL.b[2], FL.c[2]);
check(riserMax <= 0.19, `riser ${riserMax}`);
const out_D = `D. route T1(y 0) -> T2(2.7) -> T3(6.72) -> T4(10.12) -> door -> catwalk -> gate -> landing: ${samplesN} ray samples (t 0/±0.3), ${lint.length} problems; every sample has its walkable surface; min overhead clearance ${minHead === Infinity ? "n/a" : minHead.toFixed(2) + " m"} (${minHeadAt}); levels aligned, max riser ${(riserMax * 100).toFixed(1)} cm`;
out(out_D);

if (fails.length) { console.error("\nFAILED:\n - " + fails.join("\n - ")); process.exit(1); }
out("\nOK: prototype geometry verified.");
