#!/usr/bin/env node
/**
 * Independent audit of the seat data: manifest <-> original GLB <-> rooftop GLB.
 *   node scripts/verify-arena-seats.mjs
 * Exits non-zero on any mismatch. Reads files only.
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb } from "./lib/glb.mjs";

const root = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/data/arena-seats.v1.json"), "utf8"));
const files = { original: "public/models/arena_trick_neon.glb", rooftop: "public/models/arena_rooftop.web.glb" };
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };
const same = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < eps);

// --- manifest self-consistency
const ids = manifest.seats.map((s) => s.id);
check(new Set(ids).size === ids.length, "duplicate seat ids in manifest");
const regular = manifest.seats.filter((s) => s.kind === "regular");
const royal = manifest.seats.filter((s) => s.kind === "royal");
check(manifest.seats.length === 800, `manifest total ${manifest.seats.length} != 800`);
check(regular.length === 792, `regular ${regular.length} != 792`);
check(royal.length === 8, `royal ${royal.length} != 8`);
check(royal.every((s, i) => s.id === `ROYAL-0${i + 1}`), "royal ids are not ROYAL-01..08");
const tiers = {};
regular.forEach((s) => { tiers[s.tier] = (tiers[s.tier] ?? 0) + 1; check(s.id === `${s.tier}-${s.sector}-${s.block}-${s.row}-${s.seat}`, `id/fields mismatch ${s.id}`); });
check(["T1", "T2", "T3", "T4"].every((t) => tiers[t] > 0) && Object.keys(tiers).length === 4, "unexpected tier set " + Object.keys(tiers));

// --- GLBs
const report = { manifest: { total: manifest.seats.length, regular: regular.length, royal: royal.length, tiers } };
for (const [name, rel] of Object.entries(files)) {
  const { json } = readGlb(path.join(root, rel));
  const bySeatMesh = {};
  const nodeById = new Map();
  json.nodes.forEach((n) => {
    const meshName = n.mesh != null ? json.meshes[n.mesh].name : null;
    if (meshName === "Posto_Mesh" || meshName === "Posto_Royal_Mesh") (bySeatMesh[meshName] ??= []).push(n.name);
    nodeById.set(n.name, n);
  });
  check(bySeatMesh.Posto_Mesh?.length === 792, `${name}: Posto_Mesh used by ${bySeatMesh.Posto_Mesh?.length} nodes`);
  check(bySeatMesh.Posto_Royal_Mesh?.length === 8, `${name}: Posto_Royal_Mesh used by ${bySeatMesh.Posto_Royal_Mesh?.length} nodes`);
  let matched = 0;
  for (const s of manifest.seats) {
    const n = nodeById.get(s.id);
    if (!n) { check(false, `${name}: node for ${s.id} missing`); continue; }
    const wantMesh = s.kind === "royal" ? "Posto_Royal_Mesh" : "Posto_Mesh";
    check(json.meshes[n.mesh]?.name === wantMesh, `${name}: ${s.id} uses mesh ${json.meshes[n.mesh]?.name}`);
    check(same(n.translation ?? [0, 0, 0], s.position), `${name}: ${s.id} position differs`);
    matched++;
  }
  const extra = Object.values(bySeatMesh).flat().filter((id) => !ids.includes(id));
  check(extra.length === 0, `${name}: seat nodes not in manifest: ${extra.slice(0, 3)}`);
  report[name] = { seatNodesMatchingManifest: matched, postoMesh: bySeatMesh.Posto_Mesh?.length, postoRoyalMesh: bySeatMesh.Posto_Royal_Mesh?.length };
}
console.log(JSON.stringify(report, null, 2));
if (fails.length) { console.error("\nFAILED:\n - " + fails.slice(0, 20).join("\n - ")); process.exit(1); }
console.log("\nOK: 800 seats (792 regular + 8 royal) consistent across manifest, original GLB and rooftop GLB.");
