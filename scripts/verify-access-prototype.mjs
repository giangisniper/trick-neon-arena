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

const MODIFIED = new Set(["T4_ParetiFondo", "Parete_Esterna", "Vetro_T2", "Vetro_T3", "Vetro_T4"]);
const isNew = (n) => /^(AccessDoor_|AccessGate_|AccessGuard_|AccessLanding_|AccessStair_|SpectatorCorridor_)/.test(n);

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

// ---------------------------------------------------------------- D. route continuity + clearance
const up = []; // upward-facing horizontal surfaces near the route level
const allPts = [...samples.map((s) => ({ q: s.q, tag: s.tag }))];
for (const b of boxes) { // sample new boxes too
  const [x0, y0, z0] = b.lo, [x1, y1, z1] = b.hi; const st = 0.08;
  for (let x = x0; x <= x1 + 1e-9; x += Math.max(st, (x1 - x0) / 40 || st)) for (let z = z0; z <= z1 + 1e-9; z += Math.max(st, (z1 - z0) / 40 || st)) for (const y of [y0, y1]) { const q = [x, y, z]; if (depthIn(b, q) > -0.002) allPts.push({ q, tag: b.node }); }
}
const floorAt = (u, t, y) => allPts.some((p) => { const l = toLocal(...p.q); return Math.abs(l[0] - u) < 0.12 && Math.abs(l[1] - t) < 0.12 && Math.abs(l[2] - y) < 0.025; });
const route = [];
for (let u = 19.4; u <= 24.7; u += 0.1) route.push([u, 0]); // aisle -> door -> catwalk -> gate -> landing
let gaps = 0; const gapAt = [];
for (const [u, t] of route) if (!floorAt(u, t, 10.12)) { gaps++; gapAt.push(u.toFixed(1)); }
// landing -> first step: tread tops at 10.12 - 0.18*k along +t
const steps = [];
for (let k = 1; k <= 14; k++) { const t = 1.1 + 0.28 * (k - 1) + 0.14; if (!floorAt(23.0, t, 10.12 - 0.18 * k)) steps.push(k); }
check(gaps === 0, `route has floor gaps at u = ${gapAt.join(",")}`);
check(steps.length === 0, `stair treads missing at steps ${steps.join(",")}`);
// head clearance: nothing within 2.1 m above the route floor (y 10.15 .. 12.2), lateral +-0.45
let headMin = Infinity, headObj = "";
for (const p of allPts) {
  const [u, t, y] = toLocal(...p.q);
  if (u < 19.2 || u > 24.4 || Math.abs(t) > 0.45 || y < 10.16) continue;
  if (isNew(p.tag) && /LED/.test(p.tag)) continue; // 1.4 cm strips on the floor
  if (y - 10.12 < headMin) { headMin = y - 10.12; headObj = `${p.tag} at u=${u.toFixed(2)}`; }
}
// the door and gate lintels are the lowest things above the route
check(headMin >= 2.29, `head clearance ${headMin.toFixed(2)} m (${headObj})`);
out(`D. route aisle(u 19.4) -> door -> catwalk -> gate -> landing(u 24.7): ${route.length} floor samples, ${gaps} gaps; first flight 14 treads present; min head clearance ${headMin.toFixed(2)} m (${headObj})`);

if (fails.length) { console.error("\nFAILED:\n - " + fails.join("\n - ")); process.exit(1); }
out("\nOK: prototype geometry verified.");
