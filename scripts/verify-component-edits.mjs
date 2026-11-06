#!/usr/bin/env node
/**
 * Self-test of the component-edit engine on an IN-MEMORY copy of the rooftop GLB (nothing is written to the repository):
 * every supported op is applied to sample components and checked against the shared maths (src/workspace/editMath.ts).
 */
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";
import { applyComponentEdits } from "./lib/component-edits.mjs";
import { stateFromOps, transformWorldPoints, localBox } from "../src/workspace/editMath.ts";
import { loadOriginal, collectComponents, assignIds, enrich, ID_SECTORS, SECTORS } from "./lib/components.mjs";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const web = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
const before = { json: JSON.parse(JSON.stringify(web.json)), bin: Buffer.from(web.bin) };
const manifest = JSON.parse(fs.readFileSync(path.join(root, "scripts/generated/access-components.manifest.json"), "utf8"));
const fails = []; const check = (ok, m) => { if (!ok) fails.push(m); };
const cat = JSON.parse(fs.readFileSync(path.join(root, "docs/components/catalogue.json"), "utf8")).components;
const pick = (pred) => cat.find(pred).id;
const idOrig = pick((c) => c.sector === "C45" && c.microsector === "M3" && c.kind === "original" && c.type === "PV" && c.status === "unchanged");
const idProto = pick((c) => c.sector === "C45" && c.microsector === "M3" && c.kind === "prototype" && c.type === "VT");
const idNeon = pick((c) => c.sector === "C45" && c.microsector === "M3" && c.kind === "original" && c.type === "NE" && c.status === "unchanged");
const idPil = pick((c) => c.sector === "C45" && c.microsector === "M3" && c.kind === "original" && c.type === "CL" && c.status === "unchanged");
const edits = [
  { id: idOrig, label: "test move+rotate+resize", ops: [{ op: "resize", dt: -0.2, dy: 0.1, mode: "delta", anchor: "bottom" }, { op: "rotate", yawDeg: 2 }, { op: "translate", u: 0.05, t: 0.1, y: -0.02 }] },
  { id: idProto, label: "test prototype glass", ops: [{ op: "translate", t: 0.1 }, { op: "appearance", color: "#444444", opacity: 1 }] },
  { id: idNeon, label: "test emission", ops: [{ op: "appearance", emissiveIntensity: 0.5 }] },
  { id: idPil, label: "test hide", ops: [{ op: "hide" }] },
];
const snapshot = (g) => { const m = new Map(); g.json.nodes.forEach((n) => { if (n.mesh == null) return; g.json.meshes[n.mesh].primitives.forEach((p, pi) => m.set(`${n.name}#${pi}`, readAccessor(g, p.attributes.POSITION))); }); return m; };
const A = snapshot(before);
const report = {};
const outBin = applyComponentEdits(web.json, Buffer.from(web.bin), edits, { root, manifest, report });
const after = { json: web.json, bin: outBin }; const B = snapshot(after);

// expected positions of the edited vertices
const orig = loadOriginal(root);
const comps = collectComponents({ orig, web: before, manifest }, ID_SECTORS); assignIds(comps, path.join(root, "scripts/data/component-registry.json"), { dryRun: true }); enrich(comps, { web: before });
const byId = new Map(comps.map((c) => [c.id, c]));
let movedVerts = 0, changedElsewhere = 0;
const touched = new Set();
for (const e of edits) {
  const c = byId.get(e.id), s = stateFromOps(e.ops);
  const refs = c.kind === "prototype" ? c.blocks : [{ node: c.web.node, nodeIndex: c.web.nodeIndex, primitive: c.web.primitive, block: c.web.block }];
  const world = [], slots = [];
  for (const r of refs) { const node = before.json.nodes[r.nodeIndex], prim = before.json.meshes[node.mesh].primitives[r.primitive], idx = readAccessor(before, prim.indices), pos = readAccessor(before, prim.attributes.POSITION); for (const v of new Set(idx.slice(r.block * 36, r.block * 36 + 36))) { world.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); slots.push(`${r.node}#${r.primitive}:${v}`); touched.add(`${r.node}#${r.primitive}:${v}`); } }
  if (s.hidden || (!s.translate.some((x) => x) && !s.rotate.some((x) => x) && s.resize.du === null && s.resize.dt === null && s.resize.dy === null)) continue;
  const exp = transformWorldPoints(world, SECTORS[c.sector].angle, localBox(world, SECTORS[c.sector].angle), s);
  slots.forEach((k, i) => { const [key, v] = k.split(":"); const got = B.get(key); const d = Math.hypot(got[3 * +v] - exp[3 * i], got[3 * +v + 1] - exp[3 * i + 1], got[3 * +v + 2] - exp[3 * i + 2]); if (d > 1e-5) check(false, `${e.id}: vertex ${k} off by ${d}`); else movedVerts++; });
}
for (const [key, arr] of A) { const got = B.get(key); for (let v = 0; v < arr.length / 3; v++) { const same = arr[3 * v] === got[3 * v] && arr[3 * v + 1] === got[3 * v + 1] && arr[3 * v + 2] === got[3 * v + 2]; if (!same && !touched.has(`${key}:${v}`)) changedElsewhere++; } }
check(changedElsewhere === 0, `${changedElsewhere} vertices outside the edited components changed`);
check(movedVerts > 0, "no moved vertices verified");
// glb integrity: all accessors readable and finite, min/max consistent
let bad = 0;
after.json.meshes.forEach((m) => m.primitives.forEach((p) => { const a = after.json.accessors[p.attributes.POSITION], pos = readAccessor(after, p.attributes.POSITION); for (let i = 0; i < pos.length; i++) { if (!Number.isFinite(pos[i])) bad++; } for (let k = 0; k < 3; k++) { let mn = Infinity, mx = -Infinity; for (let i = k; i < pos.length; i += 3) { mn = Math.min(mn, pos[i]); mx = Math.max(mx, pos[i]); } if (Math.abs(mn - a.min[k]) > 1e-4 || Math.abs(mx - a.max[k]) > 1e-4) bad++; } if (p.indices != null) readAccessor(after, p.indices); }));
check(bad === 0, `${bad} invalid accessor values / min-max mismatches`);
const newMats = after.json.materials.filter((m) => /__ed_/.test(m.name));
check(newMats.length === 2, `expected 2 derived materials, got ${newMats.length}`);
check(report.componentEdits.length === edits.length, "log lines != layers");
// a second material layer for the same component must be refused
let refused = false; try { applyComponentEdits(JSON.parse(JSON.stringify(before.json)), Buffer.from(before.bin), [{ id: idNeon, ops: [{ op: "hide" }] }, { id: idNeon, ops: [{ op: "appearance", color: "#fff000" }] }], { root, manifest, report: {} }); } catch { refused = true; }
check(refused, "double material layer on one component was not refused");
// seats are protected
const seat = cat.find((c) => c.type === "SE").id; let seatRefused = false; try { applyComponentEdits(JSON.parse(JSON.stringify(before.json)), Buffer.from(before.bin), [{ id: seat, ops: [{ op: "translate", t: 1 }] }], { root, manifest, report: {} }); } catch { seatRefused = true; }
check(seatRefused, "a seat edit was not refused");
if (fails.length) { console.error("FAILED:\n - " + fails.join("\n - ")); process.exit(1); }
console.log(`OK: ${edits.length} layers on ${[idOrig, idProto, idNeon, idPil].join(", ")} — ${movedVerts} edited vertices match the shared maths, 0 other vertices changed, ${newMats.length} derived materials, accessors valid, seat edit refused, double material layer refused (nothing written).`);
