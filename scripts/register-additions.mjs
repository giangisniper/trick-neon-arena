#!/usr/bin/env node
/**
 * Issues permanent component ids to APPROVED additions (drafts created in /workspace) that have none yet.
 *   node scripts/register-additions.mjs [--dry]
 * Reads scripts/data/component-edits.json -> additions[] (each { key, kind, type, sector, micro, … }), takes the next free number of
 * SECTOR-M<micro>-TYPE in scripts/data/component-registry.json (counters never go back: ids are never reused), writes the id into the
 * addition and registers its fingerprint "a|<id>". Run it ONLY after the draft has been approved.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dry = process.argv.includes("--dry");
const editsFile = path.join(root, "scripts/data/component-edits.json"), regFile = path.join(root, "scripts/data/component-registry.json");
const doc = JSON.parse(fs.readFileSync(editsFile, "utf8")), reg = JSON.parse(fs.readFileSync(regFile, "utf8"));
let issued = 0;
for (const a of doc.additions ?? []) {
  if (a.id) { if (!reg.components[a.id]) { reg.components[a.id] = { fp: `a|${a.id}`, type: a.type, status: "active", sector: a.sector, micro: a.micro }; } continue; }
  const key = `${a.sector}-M${a.micro}-${a.type}`; const n = (reg.counters[key] ?? 0) + 1; reg.counters[key] = n;
  a.id = `${key}${String(n).padStart(2, "0")}`; a.approved ??= new Date().toISOString().slice(0, 10);
  reg.components[a.id] = { fp: `a|${a.id}`, type: a.type, status: "active", sector: a.sector, micro: a.micro }; issued++;
  console.log(`  ${a.key} -> ${a.id}  (${a.label ?? a.kind})`);
}
if (!dry) { fs.writeFileSync(editsFile, JSON.stringify(doc, null, 1) + "\n"); fs.writeFileSync(regFile, JSON.stringify(reg, null, 1) + "\n"); }
console.log(`${issued} id(s) issued${dry ? " (dry run, nothing written)" : ""}`);
