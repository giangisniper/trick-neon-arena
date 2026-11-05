#!/usr/bin/env node
/**
 * Read-only analysis: maps every structural block and seat of two sectors (45° corner, 0° side) of the web GLB to its microsector
 * and writes docs/proposals/microsectors/microsectors.json (+ section / plan SVG data used by the figures). Changes no asset.
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";
import { MICRO, STANDS, classify, isPrototype, SEAT_TIER } from "./lib/microsectors.mjs";

const root = path.resolve(import.meta.dirname, "..");
const glbPath = process.argv[2] ?? path.join(root, "public/models/arena_rooftop.web.glb");
const g = readGlb(glbPath);
const R = (v) => Math.round(v * 100) / 100;
const out = { source: path.relative(root, glbPath), stands: {} };
const sectorOf = (x, z) => Math.round((((Math.atan2(z, x) * 180) / Math.PI) + 360) % 360 / 45) % 8;

for (const [key, st] of Object.entries(STANDS)) {
  const k = st.angle / 45, th = (st.angle * Math.PI) / 180, ux = Math.cos(th), uz = Math.sin(th), tx = -uz, tz = ux;
  const L = (x, y, z) => [x * ux + z * uz, x * tx + z * tz, y];
  const micro = Object.fromEntries(MICRO.map((m) => [m.key, { name: m.name, nodes: {}, seats: {}, env: { u: [1e9, -1e9], y: [1e9, -1e9] }, blocks: [] }]));
  for (const n of g.json.nodes) {
    if (n.mesh == null) continue;
    const sm = /^(T\d)-/.exec(n.name);
    if (sm && n.translation) { // seat
      const [x, y, z] = n.translation; if (sectorOf(x, z) !== k) continue;
      const m = MICRO.find((q) => q.id === SEAT_TIER[sm[1]]); (micro[m.key].seats[sm[1]] = (micro[m.key].seats[sm[1]] ?? 0) + 1); (micro[m.key].seatPts ??= []).push(L(x, y, z).map(R)); continue;
    }
    for (const p of g.json.meshes[n.mesh].primitives) {
      if (p.indices == null) continue;
      const pos = readAccessor(g, p.attributes.POSITION), idx = readAccessor(g, p.indices);
      if (idx.length % 36) continue;
      for (let b = 0; b < idx.length / 36; b++) {
        const pts = []; for (let i = b * 36; i < b * 36 + 36; i++) pts.push(L(pos[3 * idx[i]], pos[3 * idx[i] + 1], pos[3 * idx[i] + 2]));
        const c = [0, 1, 2].map((a) => pts.reduce((s, q) => s + q[a], 0) / pts.length);
        if (c[0] < 7 || c[0] > 26 || Math.abs(c[1]) > c[0] * Math.tan(Math.PI / 8) + 0.6) continue; // this sector's wedge only
        const id = classify(n.name, c[0], c[1], c[2]); if (!id) continue;
        const mk = MICRO[id - 1].key, lo = [0, 1, 2].map((a) => Math.min(...pts.map((q) => q[a]))), hi = [0, 1, 2].map((a) => Math.max(...pts.map((q) => q[a])));
        const mm = micro[mk], nd = (mm.nodes[n.name] ??= { blocks: 0, u: [1e9, -1e9], t: [1e9, -1e9], y: [1e9, -1e9], prototype: isPrototype(n.name) });
        nd.blocks++; for (const [a, kk] of [[0, "u"], [1, "t"], [2, "y"]]) { nd[kk][0] = Math.min(nd[kk][0], lo[a]); nd[kk][1] = Math.max(nd[kk][1], hi[a]); }
        if (!/Neon|Vetro/.test(n.name)) { mm.env.u = [Math.min(mm.env.u[0], lo[0]), Math.max(mm.env.u[1], hi[0])]; mm.env.y = [Math.min(mm.env.y[0], lo[2]), Math.max(mm.env.y[1], hi[2])]; }
        mm.blocks.push({ n: n.name, pts: pts.map((q) => q.map(R)) });
      }
    }
  }
  for (const m of Object.values(micro)) for (const nd of Object.values(m.nodes)) for (const kk of ["u", "t", "y"]) nd[kk] = nd[kk].map(R);
  for (const m of Object.values(micro)) m.env = { u: m.env.u.map(R), y: m.env.y.map(R) };
  out.stands[key] = { label: st.label, angle: st.angle, micro };
}
fs.writeFileSync(path.join(root, "docs/proposals/microsectors/microsectors.json"), JSON.stringify(out));
for (const [key, s] of Object.entries(out.stands)) {
  console.log(`\n== ${s.label}`);
  for (const [mk, m] of Object.entries(s.micro)) console.log(mk.padEnd(3), m.name.padEnd(24), "u", m.env.u.join(".."), "y", m.env.y.join(".."), "nodes", Object.keys(m.nodes).length, "blocks", Object.values(m.nodes).reduce((a, b) => a + b.blocks, 0), "seats", JSON.stringify(m.seats));
}
