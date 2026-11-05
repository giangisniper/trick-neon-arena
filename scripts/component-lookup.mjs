#!/usr/bin/env node
/**
 * Look up a component and (optionally) preview, WITHOUT changing any file, what an edit would touch.
 *   node scripts/component-lookup.mjs C45-M3-VT01
 *   node scripts/component-lookup.mjs glass            (free-text search over ids, descriptions, nodes)
 *   node scripts/component-lookup.mjs C45-M3-RG02 --move 0.10,0,0     (u,t,y metres; t>0 = right)
 *   node scripts/component-lookup.mjs C45-M3-MV01 --height -0.20
 * Dry-run only: prints the GLB nodes / blocks / vertices that the edit would modify and whether any other component is affected.
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb } from "./lib/glb.mjs";

const root = path.resolve(import.meta.dirname, "..");
const cat = JSON.parse(fs.readFileSync(path.join(root, "docs/components/catalogue.json"), "utf8")).components;
const reg = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-registry.json"), "utf8"));
const args = process.argv.slice(2); const q = args[0];
if (!q) { console.log("usage: component-lookup.mjs <ID | text> [--move u,t,y] [--height dy] [--width dt] [--depth du]"); process.exit(1); }
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
let hits = cat.filter((c) => c.id === q.toUpperCase());
if (!hits.length) { const s = q.toLowerCase(); hits = cat.filter((c) => (c.id + " " + c.description + " " + (c.source.node ?? c.source.webNodes?.join(" ")) + " " + (c.material ?? "")).toLowerCase().includes(s)); if (hits.length !== 1) { for (const c of hits.slice(0, 40)) console.log(c.id.padEnd(14), c.type, c.description); console.log(`${hits.length} match(es)${hits.length > 40 ? " (first 40 shown)" : ""}`); process.exit(hits.length ? 0 : 2); } }
const c = hits[0]; const r = reg.components[c.id];
console.log(`${c.id}  [${c.type} · ${c.typeName}]  registry: ${r?.status ?? "?"}\n  ${c.description}\n  sector ${c.sector} · microsector ${c.microsector}${c.shared ? ` · crosses ${c.crossesMicrosectors.join(", ")}` : ""}${c.protected ? " · PROTECTED" : ""}`);
console.log(`  source: ${JSON.stringify(c.source).slice(0, 300)}`);
if (c.web) console.log(`  rooftop GLB: ${JSON.stringify(c.web)}`);
console.log(`  status: ${c.status}`);
console.log(`  centre (u,t,y) ${c.position.localCentre.join(", ")} · size ${c.dimensions.u} × ${c.dimensions.t} × ${c.dimensions.y} m · material ${c.material}`);
console.log(`  bbox local ${c.bbox.local.lo.join(", ")} → ${c.bbox.local.hi.join(", ")}`);
console.log(`  adjacent: ${c.adjacent.join(", ") || "—"}${c.carriesSeats ? `\n  carries seats: ${c.carriesSeats.join(", ")}` : ""}`);
console.log(`  editable alone: ${c.editable.independent ? "yes" : "NO"} — ${c.editable.how}`);
const mv = flag("--move"), dh = flag("--height"), dw = flag("--width"), dd = flag("--depth");
if (mv || dh || dw || dd) {
  if (c.protected) { console.log("\nDRY-RUN refused: this component is protected (seat)."); process.exit(3); }
  const web = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
  const refs = c.kind === "prototype" ? c.source.blocks : c.web?.node ? [{ node: c.web.node, nodeIndex: c.web.nodeIndex, primitive: c.web.primitive, block: c.web.block }] : [];
  console.log(`\nDRY-RUN of${mv ? ` move ${mv}` : ""}${dh ? ` height ${dh}` : ""}${dw ? ` width ${dw}` : ""}${dd ? ` depth ${dd}` : ""} (nothing is written):`);
  if (!refs.length) { console.log("  this component has no geometry in the rooftop GLB (removed): the edit would need to be applied to the original, or the component re-created."); process.exit(0); }
  let total = 0;
  for (const b of refs) {
    const node = web.json.nodes[b.nodeIndex]; const prim = web.json.meshes[node.mesh].primitives[b.primitive];
    const acc = web.json.accessors[prim.indices]; const bv = web.json.bufferViews[acc.bufferView];
    const idx = new Uint32Array(36); const size = acc.componentType === 5125 ? 4 : 2; const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0) + b.block * 36 * size;
    for (let i = 0; i < 36; i++) idx[i] = size === 4 ? web.bin.readUInt32LE(base + i * 4) : web.bin.readUInt16LE(base + i * 2);
    const verts = new Set(idx); total += verts.size;
    console.log(`  node ${b.node} · primitive ${b.primitive} · block ${b.block}: ${verts.size} vertices (accessor ${prim.attributes.POSITION}, indices ${[...verts].slice(0, 3).join(",")}…) — triangles ${b.block * 12}..${b.block * 12 + 11}`);
  }
  console.log(`  total ${total} vertices in ${refs.length} block(s); other components touched: ${c.editable.independent ? "none (vertices not shared)" : "YES — shared vertices, must be split first"}`);
  console.log(`  coordinates: u radial (away from the pit), t right(+)/left(−), y up; sector axis angle ${c.rotation.yawDeg}°.`);
  if (c.shared) console.log(`  note: the component also touches ${c.crossesMicrosectors.join(", ")} — the edit changes geometry in those microsectors too; approval needed.`);
}
