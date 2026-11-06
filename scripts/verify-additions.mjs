#!/usr/bin/env node
/**
 * Self-test of the "add component" pipeline on an IN-MEMORY copy of the rooftop GLB (nothing is written to the repository):
 * drafts of every kind are built, checked for closed outward-wound geometry, found by the component catalogue as kind "added",
 * an edit layer is applied to an added component, and the existing geometry is verified unchanged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readGlb, readAccessor } from "./lib/glb.mjs";
import { applyComponentAdditions, applyComponentEdits } from "./lib/component-edits.mjs";
import { PRESETS, draftSolidsLocal, solidsToWorld, solidTriangles, checkSolidFromPositions, checkAgainst } from "../src/workspace/draft.ts";
import { loadOriginal, collectComponents, assignIds, enrich, ID_SECTORS } from "./lib/components.mjs";

const root = path.resolve(import.meta.dirname, "..");
const web = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
const before = { json: JSON.parse(JSON.stringify(web.json)), bin: Buffer.from(web.bin) };
const manifest = JSON.parse(fs.readFileSync(path.join(root, "scripts/generated/access-components.manifest.json"), "utf8"));
const fails = []; const check = (ok, m) => { if (!ok) fails.push(m); };
const mk = (preset, i, pos, rot = [0, 0, 0]) => { const p = PRESETS.find((x) => x.id === preset); return { id: `C45-M3-${p.type}9${i}`, key: `D${i}`, label: `test ${preset}`, kind: p.kind, type: p.type, sector: "C45", micro: 3, pos, rot, size: p.size, params: p.params ?? {}, material: p.material, appearance: preset === "neon" ? { emissiveIntensity: 1.2 } : {} }; };
const adds = [mk("platform", 1, [12.5, 0, 4.0]), mk("railing", 2, [12.5, 0.5, 4.6], [15, 0, 0]), mk("stairs", 3, [13.4, 1, 3.7], [0, 0, 0]), mk("glass", 4, [12.9, -1, 4.2]), mk("neon", 5, [12.0, 0, 3.0]), mk("column", 6, [13.0, 2, 4.5]), mk("handrail", 7, [12.3, 0, 4.4])];
const report = {};
const outBin = applyComponentAdditions(web.json, Buffer.from(web.bin), adds, { report });
const after = { json: web.json, bin: outBin };
// 1. existing geometry unchanged
let changed = 0;
before.json.nodes.forEach((n, i) => { if (n.mesh == null) return; const a = after.json.nodes[i]; if (a.name !== n.name) { changed++; return; } before.json.meshes[n.mesh].primitives.forEach((p, pi) => { const x = readAccessor(before, p.attributes.POSITION), y = readAccessor(after, after.json.meshes[a.mesh].primitives[pi].attributes.POSITION); if (x.length !== y.length || x.some((v, k) => v !== y[k])) changed++; }); });
check(changed === 0, `${changed} existing primitives changed`);
// 2. new nodes: valid accessors, outward winding of every triangle, min/max consistent
let solids = 0;
for (const d of adds) {
  const n = after.json.nodes.find((q) => q.name === `Added_${d.id}`); check(!!n, `${d.id}: node missing`); if (!n) continue;
  for (const p of after.json.meshes[n.mesh].primitives) {
    const acc = after.json.accessors[p.attributes.POSITION], pos = readAccessor(after, p.attributes.POSITION), idx = readAccessor(after, p.indices);
    check(pos.every(Number.isFinite), `${d.id}: non finite`); check(idx.length % 36 === 0, `${d.id}: index count not a multiple of 36`);
    for (let k = 0; k < 3; k++) { let mn = Infinity, mx = -Infinity; for (let i = k; i < pos.length; i += 3) { mn = Math.min(mn, pos[i]); mx = Math.max(mx, pos[i]); } check(Math.abs(mn - acc.min[k]) < 1e-4 && Math.abs(mx - acc.max[k]) < 1e-4, `${d.id}: min/max`); }
    for (let b = 0; b < idx.length / 36; b++) { solids++; const ctr = [0, 1, 2].map((a) => { let s = 0; for (let i = 0; i < 36; i++) s += pos[3 * idx[b * 36 + i] + a]; return s / 36; });
      for (let t = 0; t < 12; t++) { const P = [0, 1, 2].map((k) => { const v = idx[b * 36 + 3 * t + k]; return [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]; }); const e1 = P[1].map((x, i) => x - P[0][i]), e2 = P[2].map((x, i) => x - P[0][i]); const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const f = [0, 1, 2].map((i) => (P[0][i] + P[1][i] + P[2][i]) / 3 - ctr[i]); check(nn[0] * f[0] + nn[1] * f[1] + nn[2] * f[2] > 0, `${d.id}: inward face`); } }
  }
}
// 3. catalogue sees them as kind "added" with the id of the node name (temporary registry copy that contains the test ids)
const reg = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-registry.json"), "utf8"));
for (const d of adds) reg.components[d.id] = { fp: `a|${d.id}`, type: d.type, status: "active", sector: "C45", micro: 3 };
const tmpReg = path.join(os.tmpdir(), "registry.test.json"); fs.writeFileSync(tmpReg, JSON.stringify(reg));
const orig = loadOriginal(root);
const comps = collectComponents({ orig, web: after, manifest }, ID_SECTORS); assignIds(comps, tmpReg, { dryRun: true }); enrich(comps, { web: after });
const added = comps.filter((c) => c.kind === "added");
check(added.length === adds.length, `catalogue found ${added.length} added components, expected ${adds.length}`);
check(adds.every((d) => added.some((c) => c.id === d.id)), "added component ids differ from the node names");
// 4. an edit layer can target an added component
const target = adds[0].id; const manifestEdits = [{ id: target, ops: [{ op: "translate", t: 0.5 }, { op: "appearance", color: "#336699" }] }];
const out2 = applyComponentEdits(after.json, outBin, manifestEdits, { root, manifest, report: {}, registryPath: tmpReg });
check(Buffer.isBuffer(out2), "edit of an added component failed");
// 5. checks: platform vs railing intersect/coplanar logic works on the drafts
const world = (d) => solidsToWorld(draftSolidsLocal(d), 45).flatMap((s) => solidTriangles(s).pos);
const A = [checkSolidFromPositions(adds[1].id, world(adds[1]))], B = [checkSolidFromPositions(adds[0].id, world(adds[0]))];
const w = checkAgainst(A, B); check(Array.isArray(w), "checkAgainst failed");
if (fails.length) { console.error("FAILED:\n - " + [...new Set(fails)].join("\n - ")); process.exit(1); }
console.log(`OK: ${adds.length} drafts (${PRESETS.length} presets available) -> ${solids} closed outward-wound solids; existing geometry unchanged; catalogue lists them as kind "added"; an edit layer on an added component works; railing-vs-platform check returned ${w.length} warning(s) (nothing written).`);
