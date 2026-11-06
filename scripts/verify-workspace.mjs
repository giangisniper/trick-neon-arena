#!/usr/bin/env node
/** Checks the workspace data against the component registry and the rooftop GLB; nothing is written. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readGlb } from "./lib/glb.mjs";

const root = path.resolve(import.meta.dirname, "..");
const fails = []; const check = (ok, m) => { if (!ok) fails.push(m); };
const ws = JSON.parse(fs.readFileSync(path.join(root, "public/data/workspace-C45-M3.json"), "utf8"));
const cat = JSON.parse(fs.readFileSync(path.join(root, "docs/components/catalogue.json"), "utf8")).components;
const reg = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-registry.json"), "utf8"));
const edits = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/component-edits.json"), "utf8")).edits;
const glb = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
const nodes = new Map(glb.json.nodes.map((n) => [n.name, n]));
const inScope = cat.filter((c) => c.sector === ws.sector && [ws.micro - 1, ws.micro, ws.micro + 1].includes(+c.microsector.slice(1)));
check(ws.components.length === inScope.length, `workspace has ${ws.components.length} components, catalogue ${inScope.length}`);
check(ws.components.every((c) => reg.components[c.id]?.status === "active"), "a workspace component is not an active registry id");
let blocks = 0, bad = 0;
for (const c of ws.components) {
  if (c.seatNode) { if (!nodes.has(c.seatNode)) bad++; continue; }
  if (!c.present) continue;
  for (const b of c.blocks) { const n = nodes.get(b.node); const prim = n && glb.json.meshes[n.mesh].primitives[b.primitive]; const acc = prim && glb.json.accessors[prim.indices]; if (!acc || (b.block + 1) * 36 > acc.count) bad++; blocks++; }
  if (!c.box) bad++;
}
check(bad === 0, `${bad} workspace components reference geometry that does not exist in the rooftop GLB`);
const m3 = ws.components.filter((c) => c.m === ws.micro);
check(m3.filter((c) => c.type === "SE").length === inScope.filter((c) => c.microsector === `M${ws.micro}` && c.type === "SE").length, "seat count of the microsector differs from the catalogue");
check(edits.length === 0 && ws.approvedEdits.length === 0, "there are approved edits (expected none at this stage)");
let modified = [];
for (const f of ["public/models/arena_trick_neon.glb", "public/models/arena_rooftop.web.glb", "public/data/arena-seats.v1.json"]) { try { execFileSync("git", ["diff", "--quiet", "HEAD", "--", f], { cwd: root }); } catch { modified.push(f); } }
check(modified.length === 0, `assets differ from the committed version: ${modified}`);
if (fails.length) { console.error("FAILED:\n - " + fails.join("\n - ")); process.exit(1); }
console.log(`OK: workspace data for ${ws.sector}-M${ws.micro}: ${ws.components.length} components (${m3.length} editable-scope, ${ws.components.length - m3.length} context), ${blocks} blocks resolve in the rooftop GLB, ${m3.filter((c) => c.type === "SE").length} protected seats, 0 approved edits, assets identical to the committed versions.`);
