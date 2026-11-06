#!/usr/bin/env node
/** Consistency checks of the component identification system. Exit code 1 on failure. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readGlb, readAccessor } from "./lib/glb.mjs";
import { loadSources, collectComponents, assignIds, enrich, ID_SECTORS, SECTORS } from "./lib/components.mjs";
import { classify } from "./lib/microsectors.mjs";

const root = path.resolve(import.meta.dirname, "..");
const fails = []; const check = (ok, msg) => { if (!ok) fails.push(msg); return ok; };
const cat = JSON.parse(fs.readFileSync(path.join(root, "docs/components/catalogue.json"), "utf8")).components;
const reg = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-registry.json"), "utf8"));

// 1. ids: format, uniqueness, registry agreement
const re = /^(S00|C45|S90|C135|S180|C225|C315)-M[1-7]-(RG|PA|CR|MV|MO|PV|SC|PL|CL|TR|VT|CP|NE|PO|SE)\d{2,}$/;
const ids = cat.map((c) => c.id);
check(new Set(ids).size === ids.length, "duplicate component ids");
check(ids.every((i) => re.test(i)), `malformed ids: ${ids.filter((i) => !re.test(i)).slice(0, 5)}`);
check(ids.every((i) => reg.components[i]?.status === "active"), "catalogue id missing/inactive in the registry");
check(cat.every((c) => c.id.split("-")[2].slice(0, 2) === c.type && c.id.split("-")[1] === c.microsector && c.id.split("-")[0] === c.sector), "id does not match its own sector/microsector/type");
check(!ids.some((i) => /^R270/.test(i)), "the Royal sector must not receive ids");
const counters = Object.entries(reg.counters).every(([k, n]) => { const used = Object.keys(reg.components).filter((i) => i.startsWith(k) && /^\d+$/.test(i.slice(k.length))).length; return used === n; });
check(counters, "registry counters disagree with the issued ids (a number was skipped or reused)");
console.log(`1. ids: ${ids.length} unique, well-formed, all in the registry (${Object.keys(reg.components).length} issued, ${Object.values(reg.components).filter((v) => v.status === "retired").length} retired)`);

// 2. stability: re-deriving the components from the sources must issue no new id and give every component the same id
const src = loadSources(root);
const comps = collectComponents(src, ID_SECTORS);
const { fresh } = assignIds(comps, path.join(root, "scripts/data/component-registry.json"), { dryRun: true });
check(fresh.length === 0, `re-running the identification would issue ${fresh.length} new ids (geometry or fingerprints changed)`);
check(comps.length === cat.length, `component count changed: ${comps.length} vs catalogue ${cat.length}`);
console.log(`2. stability: a fresh derivation reproduces all ${comps.length} ids, 0 new`);

// 3. every block maps to exactly one component; nothing in the catalogued sectors is left without an id
const blockOwner = new Map(); let dup = 0;
for (const c of cat) {
  const refs = (c.kind === "prototype" || c.kind === "added") ? c.source.blocks.map((b) => [b.node, b.primitive, b.block]) : c.web?.node ? [[c.web.node, c.web.primitive, c.web.block]] : [];
  for (const [n, p, b] of refs) { const k = `${n}|${p}|${b}`; if (blockOwner.has(k)) dup++; blockOwner.set(k, c.id); }
}
check(dup === 0, `${dup} GLB blocks belong to more than one component`);
const web = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
let classified = 0, unmapped = []; const sectorK = new Set(ID_SECTORS.map((s) => SECTORS[s].k));
web.json.nodes.forEach((n) => {
  if (n.mesh == null || /^(T\d|ROYAL)-/.test(n.name)) return;
  web.json.meshes[n.mesh].primitives.forEach((prim, pi) => {
    if (prim.indices == null) return; const pos = readAccessor(web, prim.attributes.POSITION), idx = readAccessor(web, prim.indices); if (idx.length % 36) return;
    for (let b = 0; b < idx.length / 36; b++) {
      const pts = []; for (let i = b * 36; i < b * 36 + 36; i++) pts.push([pos[3 * idx[i]], pos[3 * idx[i] + 1], pos[3 * idx[i] + 2]]);
      const c = [0, 1, 2].map((a) => pts.reduce((s, q) => s + q[a], 0) / 36); if (Math.hypot(c[0], c[2]) < 7) continue;
      const k = Math.round((((Math.atan2(c[2], c[0]) * 180) / Math.PI + 360) % 360) / 45) % 8; if (!sectorK.has(k)) continue;
      const th = (k * Math.PI) / 4, u = c[0] * Math.cos(th) + c[2] * Math.sin(th), t = -c[0] * Math.sin(th) + c[2] * Math.cos(th);
      if (Math.abs(t) > u * Math.tan(Math.PI / 8) + 0.6) continue;
      const nn = n.name; let m = classify(nn, u, t, c[1]); if (!m) continue; classified++;
      if (!blockOwner.has(`${nn}|${pi}|${b}`)) unmapped.push(`${nn}#${pi}.${b} (M${m})`);
    }
  });
});
check(unmapped.length === 0, `${unmapped.length} classified GLB blocks of C45/S00 have no component id: ${unmapped.slice(0, 6).join(", ")}`);
console.log(`3. coverage: every one of the ${classified} structural blocks of C45 + S00 in the rooftop GLB belongs to exactly one component`);

// 4. seats: component ids <-> seat manifest, nothing moved
const seats = JSON.parse(fs.readFileSync(path.join(root, "public/data/arena-seats.v1.json"), "utf8"));
const seatIds = new Set((seats.seats ?? seats).map((s) => s.id ?? s.seatId));
const seatComps = cat.filter((c) => c.type === "SE");
check(seatComps.every((c) => seatIds.has(c.source.node)), "a seat component does not match a seat id of the manifest");
check(seatComps.every((c) => c.protected), "seat components must be protected");
console.log(`4. seats: ${seatComps.length} seat components, all existing seat ids (manifest ${seatIds.size}), all protected`);

// 5. nothing was modified: original GLB and rooftop GLB equal their committed versions (this task only adds metadata)
let modified = [];
for (const f of ["public/models/arena_trick_neon.glb", "public/models/arena_rooftop.web.glb", "public/data/arena-seats.v1.json"]) { try { execFileSync("git", ["diff", "--quiet", "HEAD", "--", f], { cwd: root }); } catch { modified.push(f); } }
check(modified.length === 0, `assets differ from the committed version: ${modified.join(", ")}`);
console.log("5. assets: original GLB, rooftop GLB and seat manifest identical to the committed versions");

// 6. editability summary
const indep = cat.filter((c) => c.editable.independent).length;
console.log(`6. editability: ${indep}/${cat.length} components are independently editable; ${cat.filter((c) => c.shared).length} cross a microsector boundary (canonical id + references); ${cat.filter((c) => c.protected).length} protected`);
if (fails.length) { console.error("\nFAILED:\n - " + fails.join("\n - ")); process.exit(1); }
console.log("\nOK: component identification verified.");
