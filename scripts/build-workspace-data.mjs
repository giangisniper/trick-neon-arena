#!/usr/bin/env node
/**
 * Writes public/data/workspace-<SECTOR>-M<n>.json: everything the isolated microsector workspace (/workspace) needs, from the
 * component registry + the rooftop GLB. Read-only on every asset. M<n-1> and M<n+1> are included as optional context.
 *   node scripts/build-workspace-data.mjs [C45 3]
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";
import { loadSources, collectComponents, assignIds, enrich, SECTORS, ID_SECTORS, COMPONENT_TYPES } from "./lib/components.mjs";
import { MICRO } from "./lib/microsectors.mjs";
import { localBox } from "../src/workspace/editMath.ts";

const root = path.resolve(import.meta.dirname, "..");
const sector = process.argv[2] ?? "C45", micro = +(process.argv[3] ?? 3);
const src = loadSources(root);
const comps = collectComponents(src, ID_SECTORS);
assignIds(comps, path.join(root, "scripts/data/component-registry.json"), { dryRun: true });
enrich(comps, src);
const R3 = (v) => Math.round(v * 1000) / 1000, R = (a) => a.map(R3);
const web = src.web;
const nodeIdx = new Map(web.json.nodes.map((n, i) => [n.name, i]));
const blockWorld = (r) => { // 24 world vertices of one web block
  const node = web.json.nodes[nodeIdx.get(r.node)], prim = web.json.meshes[node.mesh].primitives[r.primitive];
  const idx = readAccessor(web, prim.indices), pos = readAccessor(web, prim.attributes.POSITION), out = [];
  for (const v of new Set(idx.slice(r.block * 36, r.block * 36 + 36))) out.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]);
  return out;
};
const wanted = comps.filter((c) => c.sector === sector && [micro - 1, micro, micro + 1].includes(c.micro));
const out = [];
for (const c of wanted) {
  const refs = (c.kind === "prototype" || c.kind === "added") ? c.blocks.map((b) => ({ node: b.node, primitive: b.primitive, block: b.block })) : c.kind === "original" && c.web?.present ? [{ node: c.web.node, primitive: c.web.primitive, block: c.web.block }] : [];
  let box = null;
  if (refs.length) { const w = refs.flatMap(blockWorld); box = localBox(w, SECTORS[sector].angle); }
  out.push({
    id: c.id, m: c.micro, type: c.type, typeName: COMPONENT_TYPES[c.type], desc: c.desc, kind: c.kind,
    node: (c.kind === "prototype" || c.kind === "added") ? c.node.split(" + ") : [c.node],
    source: (c.kind === "prototype" || c.kind === "added") ? { tag: c.tag, generatedBy: c.kind === "added" ? "scripts/data/component-edits.json (additions)" : "scripts/lib/access-prototype.mjs" } : c.kind === "original" ? { nodeIndex: c.nodeIndex, mesh: c.meshIndex, primitive: c.primitive, block: c.block, triangles: [c.block * 12, c.block * 12 + 11] } : { nodeIndex: c.nodeIndex, mesh: c.meshIndex },
    blocks: refs, seatNode: c.kind === "seat" ? c.node : undefined,
    box: box ? { lo: R(box.lo), hi: R(box.hi) } : null,
    center: c.center, dims: c.dims, worldCenter: c.worldCenter, yawDeg: c.yawDeg, pitchDeg: c.pitchDeg,
    material: c.material, adjacent: c.adjacent ?? [], carriesSeats: c.seatsOn?.length ? c.seatsOn : undefined,
    editable: c.editable, protected: c.protected, shared: c.shared, crosses: c.crosses.map((m) => `M${m}`), status: c.webStatus,
    present: c.kind === "seat" || refs.length > 0,
  });
}
out.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
const edits = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-edits.json"), "utf8")).edits ?? [];
const dir = path.join(root, "public/data"); fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `workspace-${sector}-M${micro}.json`);
fs.writeFileSync(file, JSON.stringify({ schema: 1, sector, micro, microName: MICRO[micro - 1].name, sectorLabel: SECTORS[sector].label, angleDeg: SECTORS[sector].angle, glb: "/models/arena_rooftop.web.glb", context: [micro - 1, micro + 1].filter((m) => m >= 1 && m <= 7), components: out, approvedEdits: edits }));
const n = (m) => out.filter((c) => c.m === m).length;
console.log(`${path.relative(root, file)}: ${out.length} components (M${micro}: ${n(micro)}, context M${micro - 1}: ${n(micro - 1)}, M${micro + 1}: ${n(micro + 1)}), ${fs.statSync(file).size} B`);
