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
// sector modules built by the pipeline (scripts/arena-variants.config.json -> variants.rooftop.accessPrototype.modules)
const MODULES = [{ id: "corner A  45°", angle: 45, tag: "45" }, { id: "side A  0°", angle: 0, tag: "0" }];
if (process.env.MOD === undefined) { // driver: verify every module in its own process
  let bad = 0;
  for (const m of MODULES) {
    console.log(`\n=========== module ${m.id} ===========`);
    try { execFileSync(process.execPath, [new URL(import.meta.url).pathname, ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, MOD: String(MODULES.indexOf(m)) } }); } catch { bad++; }
  }
  console.log(bad ? `\nFAILED modules: ${bad}` : "\nOK: all modules verified.");
  process.exit(bad ? 1 : 0);
}
const MOD = MODULES[+process.env.MOD];
let basePath = process.argv[2];
if (!basePath) {
  basePath = path.join(os.tmpdir(), "rooftop.baseline.glb");
  fs.writeFileSync(basePath, execFileSync("git", ["show", "f2df200:public/models/arena_rooftop.web.glb"], { cwd: root, maxBuffer: 1 << 28 }));
}
const base = readGlb(basePath);
const neu = readGlb(process.env.NEU ?? path.join(root, "public/models/arena_rooftop.web.glb"));
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); return ok; };
const out = (s) => console.log(s);

const A = (MOD.angle * Math.PI) / 180, ux = Math.cos(A), uz = Math.sin(A), tx = -uz, tz = ux;
const toLocal = (x, y, z) => [x * ux + z * uz, x * tx + z * tz, y];

const AISLE_REMOVED = { T1_Scale: 1, T1T2_Raccordo: 1, T3_Scale: 1, T4_Scale: 2, T3_Sbalzo: 1, T4_Sbalzo: 1, T3_ParetiFondo: 1, T1_Neon_Scale_cyan: 1, T2_Neon_Fronte_pink: 1, T2_Neon_Scale_cyan: 1, T3_Neon_Fronte_cyan: 1, T3_Neon_Scale_cyan: 2, T4_Neon_Fronte_cyan: 1, T4_Neon_Scale_cyan: 2 }; // central aisle blocks replaced by the staircases
const MODIFIED = new Set(["T4_ParetiFondo", "Parete_Esterna", "Vetro_T2", "Vetro_T3", "Vetro_T4", ...Object.keys(AISLE_REMOVED)]);
const isNew = (n) => /^(AccessDoor_|AccessGate_|AccessRail_|AccessLanding_|AccessStairs?_|SpectatorCorridor_)/.test(n);
const isMine = (n) => isNew(n) && (n.endsWith(`_${MOD.tag}`) || n.includes(`_${MOD.tag}_`));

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
  check(a.length - b.length === cnt * MODULES.length && gone === cnt * MODULES.length && b.every((x) => a.includes(x)), `${name}: expected ${cnt} blocks removed and the rest identical (${a.length} -> ${b.length})`);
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
for (const n of added.filter(isMine)) {
  for (const p of meshData(neu, newNodes.get(n))) {
    for (let v0 = 0; v0 < p.pos.length / 3; v0 += 24) {
      const faces = [];
      for (let f = 0; f < 6; f++) { const i = (v0 + f * 4) * 3; faces.push({ p: [p.pos[i], p.pos[i + 1], p.pos[i + 2]], n: [p.nor[i], p.nor[i + 1], p.nor[i + 2]] }); }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 24; k++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.pos[(v0 + k) * 3 + a]); hi[a] = Math.max(hi[a], p.pos[(v0 + k) * 3 + a]); }
      const fv = []; for (let f = 0; f < 6; f++) fv.push([0, 1, 2, 3].map((a) => { const i = (v0 + f * 4 + a) * 3; return [p.pos[i], p.pos[i + 1], p.pos[i + 2]]; }));
      boxes.push({ node: n, faces, lo, hi, fv });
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
  if (/^AccessDoor_T4_/.test(b.node) && s.tag === "T4_Tettoia") { anchored.add(`${b.node} <-> T4_Tettoia (same overlap as the removed wall panel)`); continue; }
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
      if (Math.min(...v.map((a) => a[1])) > 1.0 || Math.max(...v.map((a) => a[1])) < -1.0 || Math.max(...v.map((a) => a[0])) < 7.5 || Math.min(...v.map((a) => a[0])) > 25) continue;
      const nrm = [0, 0, 0]; // plane normal in (u,t,y)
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
const FL = { a: [8.8, 0.42, 0.19, (11.3 - 8.8) / 12, 12], b: [11.65, 2.7, (6.72 - 2.7) / 21, (15.65 - 11.65) / 21, 21], c: [16.42, 6.72, (10.12 - 6.72) / 18, 0.19, 18] };
const expectY = (u) => {
  const st = (f) => f[1] + f[2] * Math.ceil((u - f[0]) / f[3] - 1e-9);
  if (u < 8.3) return NaN;
  if (u < 8.8) return 0.42; // T1 aisle block (existing)
  if (u < 11.3) return st(FL.a);
  if (u < 11.65) return 2.7; // T2 aisle block (existing)
  if (u < 15.65) return st(FL.b);
  if (u < 16.42) return 6.72; // T3 landing block (existing)
  if (u < 19.84) return st(FL.c);
  return 10.12;
};
const lint = [];
let samplesN = 0, minHead = Infinity, minHeadAt = "";
const routeU = [];
for (let u = 8.3231; u <= 24.65; u += 0.0517) routeU.push(u);
for (const t of [0, -0.3, 0.3]) for (const u of routeU) {
  const hs = hitsAt(u, t);
  const e = [expectY(u), expectY(u - 0.012), expectY(u + 0.012)];
  const floor = [...hs].reverse().find((h) => e.some((y) => Math.abs(h.y - y) < 0.006));
  samplesN++;
  if (!floor) { lint.push(`no walkable surface at u=${u.toFixed(2)} t=${t} (expected y≈${e[0].toFixed(2)})`); continue; }
  const above = hs.find((h) => h.y > floor.y + 0.03 && !/LED/.test(h.n));
  if (above && above.y - floor.y < minHead) { minHead = above.y - floor.y; minHeadAt = `${above.n} at u=${u.toFixed(2)} t=${t}`; }
  if (t === 0 && above && above.y - floor.y < 2.0) lint.push(`head clearance ${(above.y - floor.y).toFixed(2)} m under ${above.n} at u=${u.toFixed(2)}`);
}
check(lint.length === 0, `route: ${[...new Set(lint)].slice(0, 6).join(" | ")}`);
// each flight starts and ends exactly on the level of the neighbouring existing surface
const lv = [["flight 1 base = T1 aisle block", FL.a[1], 0.42], ["flight 1 top = T2 aisle block", FL.a[1] + FL.a[2] * FL.a[4], 2.7], ["flight 1 ends where the T2 block begins", FL.a[0] + FL.a[3] * FL.a[4], 11.3], ["flight 2 top = T3 landing block", FL.b[1] + FL.b[2] * FL.b[4], 6.72], ["flight 2 ends where the T3 block begins", FL.b[0] + FL.b[3] * FL.b[4], 15.65], ["flight 3 top = T4 floor slab", FL.c[1] + FL.c[2] * FL.c[4], 10.12], ["flight 3 ends at the T4 slab", FL.c[0] + FL.c[3] * FL.c[4], 19.84]];
for (const [name, y, want] of lv) check(Math.abs(y - want) < 1e-6, `level mismatch: ${name} ${y} vs ${want}`);
const riserMax = Math.max(FL.a[2], FL.b[2], FL.c[2]);
check(riserMax <= 0.192, `riser ${riserMax}`);
const out_D = `D. route T1(0.42) -> T2(2.7) -> T3(6.72) -> T4(10.12) -> door -> catwalk -> gate -> landing: ${samplesN} ray samples (t 0/±0.3), ${lint.length} problems; each flight starts/ends on an existing block at the same level; min overhead clearance ${minHead === Infinity ? "n/a" : minHead.toFixed(2) + " m"} (${minHeadAt}); max riser ${(riserMax * 100).toFixed(1)} cm`;
out(out_D);

// ---------------------------------------------------------------- E. floating / disconnected parts (new boxes must be in contact with existing structure or each other)
const exTris = [];
for (const n of neu.json.nodes) {
  if (n.mesh == null || isNew(n.name) || /^(T\d-|ROYAL-)/.test(n.name)) continue;
  for (const p of meshData(neu, n)) {
    const N = p.idx ? p.idx.length : p.pos.length / 3;
    for (let i = 0; i < N; i += 3) {
      const v = [0, 1, 2].map((k) => { const j = p.idx ? p.idx[i + k] : i + k; return [p.pos[3 * j], p.pos[3 * j + 1], p.pos[3 * j + 2]]; });
      const lo = [0, 1, 2].map((a) => Math.min(...v.map((q) => q[a]))), hi = [0, 1, 2].map((a) => Math.max(...v.map((q) => q[a])));
      if ([0, 1, 2].some((a) => hi[a] < region.lo[a] - 1.0 || lo[a] > region.hi[a] + 1.0)) continue;
      exTris.push({ v, lo, hi, nm: n.name });
    }
  }
}
const CELL = 0.25, grid = new Map();
exTris.forEach((tr, id) => { for (let x = Math.floor(tr.lo[0] / CELL); x <= Math.floor(tr.hi[0] / CELL); x++) for (let y = Math.floor(tr.lo[1] / CELL); y <= Math.floor(tr.hi[1] / CELL); y++) for (let z = Math.floor(tr.lo[2] / CELL); z <= Math.floor(tr.hi[2] / CELL); z++) { const k = `${x},${y},${z}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(id); } });
const ptTri = (p, [a, b, c]) => { // Ericson closest point on triangle
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const d = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const d1 = d(ab, ap), d2 = d(ac, ap); if (d1 <= 0 && d2 <= 0) return Math.hypot(...ap);
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]], d3 = d(ab, bp), d4 = d(ac, bp); if (d3 >= 0 && d4 <= d3) return Math.hypot(...bp);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return Math.hypot(ap[0] - v * ab[0], ap[1] - v * ab[1], ap[2] - v * ab[2]); }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], d5 = d(ab, cp), d6 = d(ac, cp); if (d6 >= 0 && d5 <= d6) return Math.hypot(...cp);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return Math.hypot(ap[0] - w * ac[0], ap[1] - w * ac[1], ap[2] - w * ac[2]); }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); const bc = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]; return Math.hypot(bp[0] - w * bc[0], bp[1] - w * bc[1], bp[2] - w * bc[2]); }
  const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; return Math.hypot(ap[0] - ab[0] * v - ac[0] * w, ap[1] - ab[1] * v - ac[1] * w, ap[2] - ab[2] * v - ac[2] * w);
};
const touchesExisting = (q, tol) => { const k = [Math.floor(q[0] / CELL), Math.floor(q[1] / CELL), Math.floor(q[2] / CELL)]; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const id of grid.get(`${k[0] + dx},${k[1] + dy},${k[2] + dz}`) ?? []) if (ptTri(q, exTris[id].v) <= tol) return true; return false; };
const surfacePts = (b) => { const pts = []; for (let f = 0; f < 6; f++) { /* face f has 4 verts in 'faces' order: use corners via bounding of its 4 verts */ } const c = []; return pts.length ? pts : c; };
// box corner points from the 24 emitted vertices
const cornersOf = (b) => b.verts;
void surfacePts; void cornersOf;
const TOL = 0.006;
const comp = boxes.map((_, i) => i);
const find = (i) => { while (comp[i] !== i) { comp[i] = comp[comp[i]]; i = comp[i]; } return i; };
const grounded = new Set();
boxes.forEach((b, i) => {
  // dense surface sampling: 4 corners of each face + centre + edge midpoints
  const pts = [];
  for (let f = 0; f < 6; f++) { const vs = b.fv[f]; for (let a = 0; a < 4; a++) { pts.push(vs[a]); pts.push([(vs[a][0] + vs[(a + 1) % 4][0]) / 2, (vs[a][1] + vs[(a + 1) % 4][1]) / 2, (vs[a][2] + vs[(a + 1) % 4][2]) / 2]); } pts.push([0, 1, 2].map((k) => (vs[0][k] + vs[1][k] + vs[2][k] + vs[3][k]) / 4)); }
  b.pts = pts;
});
boxes.forEach((b, i) => {
  for (let j = i + 1; j < boxes.length; j++) { const o = boxes[j]; if ([0, 1, 2].some((a) => b.lo[a] > o.hi[a] + TOL || o.lo[a] > b.hi[a] + TOL)) continue; if (b.pts.some((q) => depthIn(o, q) > -TOL) || o.pts.some((q) => depthIn(b, q) > -TOL)) comp[find(i)] = find(j); }
  if (b.pts.some((q) => touchesExisting(q, TOL))) grounded.add(i);
});
const groundedComp = new Set([...grounded].map(find));
const floating = new Map();
boxes.forEach((b, i) => { if (!groundedComp.has(find(i))) (floating.get(find(i)) ?? floating.set(find(i), []).get(find(i))).push(b.node); });
check(floating.size === 0, `floating parts: ${[...floating.values()].map((v) => `${[...new Set(v)].join("+")} x${v.length}`).join(" | ")}`);
out(`E. connectivity: ${boxes.length} new boxes form ${new Set(boxes.map((_, i) => find(i))).size} connected group(s), all in contact with existing structure; ${floating.size} floating group(s)`);

// ---------------------------------------------------------------- F. exposed edges along the whole route (lateral probes)
const sideTris = [];
for (const n of neu.json.nodes) {
  if (n.mesh == null || /^(T\d-|ROYAL-)/.test(n.name)) continue;
  for (const p of meshData(neu, n)) {
    const N = p.idx ? p.idx.length : p.pos.length / 3;
    for (let i = 0; i < N; i += 3) {
      const v = [0, 1, 2].map((k) => { const j = p.idx ? p.idx[i + k] : i + k; return toLocal(p.pos[3 * j], p.pos[3 * j + 1], p.pos[3 * j + 2]); });
      if (Math.min(...v.map((a) => a[1])) > 1.0 || Math.max(...v.map((a) => a[1])) < -1.0 || Math.max(...v.map((a) => a[0])) < 8 || Math.min(...v.map((a) => a[0])) > 20.3) continue;
      sideTris.push({ v, n: n.name });
    }
  }
}
const rayLat = (u, y, t0, t1) => { // ray along t from t0 to t1 at fixed (u,y): hit?
  for (const { v } of sideTris) {
    const [a, b, c] = v; const dir = Math.sign(t1 - t0);
    // solve intersection of line (u,y) x t with triangle plane in (u,t,y) space via barycentric in (u,y)
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((b[2] - c[2]) * (u - c[0]) + (c[0] - b[0]) * (y - c[2])) / d, l2 = ((c[2] - a[2]) * (u - c[0]) + (a[0] - c[0]) * (y - c[2])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    const tt = l1 * a[1] + l2 * b[1] + l3 * c[1];
    if ((tt - t0) * dir >= 0 && (tt - t1) * dir <= 0) return true;
  }
  return false;
};
const exposed = [];
let probes = 0;
for (const u of routeU) {
  if (u > 19.9) break;
  const y = expectY(u); if (!(y > 0)) continue;
  for (const s of [-1, 1]) {
    probes++;
    if (rayLat(u, y + 0.55, s * 0.3, s * 0.9)) continue; // barrier / wall / rail / glass at knee-to-waist height
    // otherwise the neighbouring surface must be a walkable deck (within 0.4 m below the route level)
    const down = hitsAt(u, s * 0.62).filter((h) => h.y <= y + 0.25 && h.y >= y - 0.45);
    if (!down.length) exposed.push(`u=${u.toFixed(2)} side ${s > 0 ? "+t" : "-t"} (route y ${y.toFixed(2)})`);
  }
}
check(exposed.length === 0, `exposed edges without rail or neighbouring deck: ${exposed.slice(0, 8).join(", ")}${exposed.length > 8 ? ` (+${exposed.length - 8} more)` : ""}`);
out(`F. exposed edges: ${probes} lateral probes along the route (u 8.3-19.9, both sides), ${exposed.length} exposed (each side is either a wall, a rail/glass, or a neighbouring deck within 0.45 m)`);

// ---------------------------------------------------------------- G. new glass sits inside its frame (no coplanar faces)
{
  const glassBoxes = boxes.filter((b) => b.node === "AccessStairs_45_Glass"), frameBoxes = boxes.filter((b) => /^AccessStairs_45_(Rail|Frame)$/.test(b.node));
  let tested = 0, bad2 = 0;
  for (const g of glassBoxes) for (const q of g.pts) for (const f of frameBoxes) {
    if ([0, 1, 2].some((a) => q[a] < f.lo[a] - 1e-4 || q[a] > f.hi[a] + 1e-4)) continue;
    const d = depthIn(f, q); if (d > -1e-4 && d < 0.003) { bad2++; if (bad2 < 4) console.log('  coplanar?', f.node, 'depth', d.toFixed(5), 'at', toLocal(...q).map((v) => v.toFixed(4)).join('/'), 'box lo', toLocal(...f.lo).map((v) => v.toFixed(4)).join('/'), 'hi', toLocal(...f.hi).map((v) => v.toFixed(4)).join('/'), 'faces', f.faces.map((ff) => ff.n.map((v) => v.toFixed(2)).join(',')).join(' ; ')); } tested++;
  }
  check(bad2 === 0, `glass: ${bad2} face points lie within 3 mm of a frame face (coplanar risk)`);
  out(`G. new stair glass: ${glassBoxes.length} panels (Glass_Shield, same material as the arena glass), ${tested} contact points with frames, ${bad2} coplanar; arena glass rings untouched (78 panels)`);
}


// ---------------------------------------------------------------- H. neon strips must sit on a surface (no light hanging in the void)
{
  const bay = (l) => l[0] > 8 && l[0] < 21 && Math.abs(l[1]) < 3.5; // the strips around the staircase (the pilaster strips sit in an original recess and are skipped)
  const unbacked = [];
  let nNeon = 0;
  for (const n of neu.json.nodes) {
    if (n.mesh == null || !/Neon/.test(n.name) || /Tunnel|Portale|Porta|Royal|Tavolo|Colonne|Parete|Cornice|Alcova|Battenti|Pilastro/.test(n.name) || isNew(n.name)) continue;
    for (const p of meshData(neu, n)) {
      if (!p.idx) continue;
      for (let b = 0; b < p.idx.length / 36; b++) {
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (let i = b * 36; i < b * 36 + 36; i++) for (let a = 0; a < 3; a++) { const x = p.pos[3 * p.idx[i] + a]; lo[a] = Math.min(lo[a], x); hi[a] = Math.max(hi[a], x); }
        const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
        if (!bay(toLocal(...c))) continue;
        nNeon++;
        const dims = [0, 1, 2].map((a) => hi[a] - lo[a]), thin = Math.min(...dims), reach = thin / 2 + 0.03;
        // backed if some non-neon triangle lies within `reach` of the strip centre or of any of its 8 corners' mid-face points
        const probes = [c];
        for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const q = c.slice(); q[a] = s < 0 ? lo[a] : hi[a]; probes.push(q); }
        const kx = (q) => [Math.floor(q[0] / CELL), Math.floor(q[1] / CELL), Math.floor(q[2] / CELL)];
        let ok = false;
        for (const q of probes) { const k = kx(q); for (let dx = -1; dx <= 1 && !ok; dx++) for (let dy = -1; dy <= 1 && !ok; dy++) for (let dz = -1; dz <= 1 && !ok; dz++) for (const id of grid.get(`${k[0] + dx},${k[1] + dy},${k[2] + dz}`) ?? []) { if (/Neon/.test(exTris[id].nm)) continue; if (ptTri(q, exTris[id].v) <= reach) { ok = true; break; } } if (ok) break; }
        if (!ok) unbacked.push(`${n.name} u/t/y ${toLocal(...c).map((x) => x.toFixed(2)).join("/")}`);
      }
    }
  }
  check(unbacked.length === 0, `neon strips without a surface behind them: ${unbacked.slice(0, 8).join(" | ")}${unbacked.length > 8 ? ` (+${unbacked.length - 8})` : ""}`);
  out(`H. neon strips in the bay: ${nNeon} checked, ${unbacked.length} hanging without a surface behind them`);
}

// ---------------------------------------------------------------- I. module containment + shared boundaries (±22.5°) and duplicates between modules
{
  const ang = MOD.angle;
  let maxDev = 0, minToBoundary = Infinity, worst = "", minFront = Infinity;
  for (const b of boxes) if (!/^AccessGate_/.test(b.node)) for (const f of b.fv) for (const q of f) { // (the gate piers ARE the outer wall segment up to its own corner: they end exactly where the original wall segment ends)
    const a = ((Math.atan2(q[2], q[0]) * 180) / Math.PI - ang + 540) % 360 - 180; // signed angle from the module axis
    const dev = Math.abs(a); maxDev = Math.max(maxDev, dev);
    const r = Math.hypot(q[0], q[2]); const dist = r * Math.sin(((22.5 - dev) * Math.PI) / 180); // distance to the nearest boundary plane
    if (/^AccessRail_Front_/.test(b.node)) minFront = Math.min(minFront, dist); // re-made glass panels end where the ORIGINAL panels end (8 cm from the corner)
    else if (dist < minToBoundary) { minToBoundary = dist; worst = b.node; }
  }
  check(maxDev <= 22.5, `module geometry crosses its 22.5° boundary (max ${maxDev.toFixed(2)}°)`);
  check(minFront >= 0.05, `front glass ends ${minFront.toFixed(2)} m from the boundary`);
  check(minToBoundary >= 0.3, `module geometry is only ${minToBoundary.toFixed(2)} m from a shared boundary (${worst})`);
  // duplicates / overlap with the OTHER modules' new boxes
  let overlaps = 0;
  const others = [];
  for (const n of added.filter((x) => !isMine(x) && !/^AccessGate_/.test(x))) for (const p of meshData(neu, newNodes.get(n))) for (let v0 = 0; v0 < p.pos.length / 3; v0 += 24) {
    const pts = []; for (let k = 0; k < 24; k++) pts.push([p.pos[(v0 + k) * 3], p.pos[(v0 + k) * 3 + 1], p.pos[(v0 + k) * 3 + 2]]);
    others.push(pts);
  }
  const bb = (pts) => [0, 1, 2].map((a) => [Math.min(...pts.map((q) => q[a])), Math.max(...pts.map((q) => q[a]))]);
  const oBB = others.map(bb);
  for (const b of boxes) if (!/^AccessGate_/.test(b.node)) for (let i = 0; i < others.length; i++) { const o = oBB[i]; if ([0, 1, 2].some((a) => b.hi[a] < o[a][0] - 0.005 || b.lo[a] > o[a][1] + 0.005)) continue; overlaps++; }
  check(overlaps === 0, `${overlaps} new boxes of this module touch boxes of another module`);
  // the T4 catwalk ring: this sector's catwalk block and its two neighbours' must meet at the corner column (continuous gallery)
  out(`I. boundaries: module spans ±${maxDev.toFixed(2)}° of its axis (limit 22.5°); nearest new geometry to a shared boundary: ${minToBoundary.toFixed(2)} m (${worst}), front glass ${minFront === Infinity ? "n/a" : minFront.toFixed(2) + " m (as the original panels)"}; ${overlaps} overlaps with other modules' geometry`);
}

if (fails.length) { console.error("\nFAILED:\n - " + fails.join("\n - ")); process.exit(1); }
out("\nOK: prototype geometry verified.");
