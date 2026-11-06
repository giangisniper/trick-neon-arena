#!/usr/bin/env node
/**
 * Builds web-ready variants of the Neon Arena GLB plus the seat manifest.
 *
 *   node scripts/build-arena-variants.mjs
 *
 * Reads scripts/arena-variants.config.json. The source GLB is opened
 * read-only and never modified. Everything is deterministic, so the committed
 * outputs can be regenerated and diffed at any time.
 *
 * Per variant it:
 *  1. removes the configured nodes (and, transitively, every mesh / accessor /
 *     buffer view / material that nothing else references),
 *  2. strips the felt textures (the source has no UVs, so they can't be used),
 *  3. fixes face-culling: the Blender export marks every material
 *     doubleSided. Only geometry with open boundary edges (table felt, rim and
 *     neon strips) genuinely needs it, so closed meshes are set to one-sided
 *     and open primitives get a dedicated double-sided material clone.
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb, readAccessor, writeGlb } from "./lib/glb.mjs";
import { applyAccessPrototype } from "./lib/access-prototype.mjs";

// approved component edits (Task 3.9): ordered layers, resolved through the component registry (scripts/lib/component-edits.mjs)
const editsFile = path.join(path.resolve(import.meta.dirname, ".."), "scripts/data/component-edits.json");
const editsDoc = fs.existsSync(editsFile) ? JSON.parse(fs.readFileSync(editsFile, "utf8")) : {};
const approvedEdits = editsDoc.edits ?? [], approvedAdditions = editsDoc.additions ?? [];
let applyComponentEdits = null, applyComponentAdditions = null;
if (approvedEdits.length || approvedAdditions.length) { process.removeAllListeners("warning"); ({ applyComponentEdits, applyComponentAdditions } = await import("./lib/component-edits.mjs")); }

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "scripts/arena-variants.config.json"), "utf8"));
const sourcePath = path.join(root, config.source);

// ---------------------------------------------------------------- topology --
/** Number of open (boundary) edges of a primitive, after welding by position. */
function openEdgeCount(src, prim) {
  const pos = readAccessor(src, prim.attributes.POSITION);
  const idx = prim.indices != null ? readAccessor(src, prim.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const weld = new Map();
  const wid = new Uint32Array(pos.length / 3);
  for (let i = 0; i < wid.length; i++) {
    const k = `${Math.round(pos[3 * i] * 1e4)},${Math.round(pos[3 * i + 1] * 1e4)},${Math.round(pos[3 * i + 2] * 1e4)}`;
    if (!weld.has(k)) weld.set(k, weld.size);
    wid[i] = weld.get(k);
  }
  const edges = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    for (const [u, v] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) {
      const a = wid[u], b = wid[v];
      if (a === b) continue;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const c of edges.values()) if (c === 1) open++;
  return open;
}

// ------------------------------------------------------------ seat manifest --
const SEAT_RE = /^(T\d)-([A-Z]{1,2})-(B\d+)-(R\d+)-(S\d+)$/;
const ROYAL_RE = /^ROYAL-(\d+)$/;

function yawFromQuaternion([x, y, z, w] = [0, 0, 0, 1]) {
  return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
}
const r3 = (n) => Math.round(n * 1000) / 1000;

function buildSeatManifest(json) {
  const seats = [];
  for (const n of json.nodes) {
    const m = SEAT_RE.exec(n.name ?? "");
    const r = ROYAL_RE.exec(n.name ?? "");
    if (!m && !r) continue;
    const t = n.translation ?? [0, 0, 0];
    seats.push({
      id: n.name,
      kind: r ? "royal" : "regular",
      ...(m ? { tier: m[1], sector: m[2], block: m[3], row: m[4], seat: m[5] } : { royalIndex: Number(r[1]) }),
      position: t.map(r3),
      yaw: r3(yawFromQuaternion(n.rotation)),
    });
  }
  const regular = seats.filter((s) => s.kind === "regular").length;
  const royal = seats.length - regular;
  if (regular !== 792 || royal !== 8) throw new Error(`Seat count mismatch: ${regular} regular / ${royal} royal (expected 792 / 8)`);
  return { version: 1, source: path.basename(config.source), counts: { regular, royal }, seats };
}

// ------------------------------------------------------------------ variant --
function buildVariant(name, v, glb) {
  const json = structuredClone(glb.json);
  let bin = Buffer.from(glb.bin); // private copy: geometry edits below must never touch the source buffer
  const report = { removed: [], doubleSidedPrims: [] };

  // 0. glass embedding: move the top face of each glass panel into its steel rail (see config reason)
  if (v.glassEmbed) {
    const re = new RegExp(v.glassEmbed.meshPattern);
    const dy = v.glassEmbed.intoFrameMetres;
    report.embedded = [];
    for (const node of json.nodes) {
      if (node.mesh == null || !re.test(node.name)) continue;
      for (const prim of json.meshes[node.mesh].primitives) {
        const acc = json.accessors[prim.attributes.POSITION];
        const bv = json.bufferViews[acc.bufferView];
        const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
        const stride = bv.byteStride ?? 12;
        const top = acc.max[1];
        let moved = 0;
        for (let i = 0; i < acc.count; i++) {
          const o = base + i * stride + 4;
          if (Math.abs(bin.readFloatLE(o) - top) < 1e-5) { bin.writeFloatLE(bin.readFloatLE(o) + dy, o); moved++; }
        }
        acc.max[1] = top + dy;
        report.embedded.push(`${node.name}: ${moved} top vertices raised ${dy * 1000} mm`);
      }
    }
  }

  // 0b. spectator access prototype (one aisle bay), see scripts/lib/access-prototype.mjs
  if (v.accessPrototype?.enabled) bin = applyAccessPrototype(json, bin, v.accessPrototype, report);
  if (report.componentManifest) { // logical component tags of the generated (prototype) geometry, consumed by scripts/build-component-catalogue.mjs
    fs.mkdirSync(path.join(root, "scripts/generated"), { recursive: true });
    fs.writeFileSync(path.join(root, "scripts/generated/access-components.manifest.json"), JSON.stringify(report.componentManifest));
  }

  // 0c. approved component edits (preview-approved changes saved as pipeline layers; none by default)
  if (approvedAdditions.length) bin = applyComponentAdditions(json, bin, approvedAdditions, { report });
  if (approvedEdits.length) bin = applyComponentEdits(json, bin, approvedEdits, { root, manifest: report.componentManifest ?? [], report });

  // 1. node removal
  const rules = v.removeNodes.map((r) => ({ ...r, re: new RegExp(r.pattern) }));
  const drop = new Set();
  json.nodes.forEach((n, i) => { if (rules.some((r) => r.re.test(n.name ?? ""))) drop.add(i); });
  report.removed = [...drop].map((i) => json.nodes[i].name);
  if (json.nodes.some((n) => n.children?.length)) throw new Error("Hierarchy not flat; extend the script before pruning children.");
  const nodeMap = new Map();
  const keptNodes = [];
  json.nodes.forEach((n, i) => { if (!drop.has(i)) { nodeMap.set(i, keptNodes.length); keptNodes.push(n); } });
  json.nodes = keptNodes;
  json.scenes.forEach((s) => { s.nodes = s.nodes.filter((i) => nodeMap.has(i)).map((i) => nodeMap.get(i)); });

  // 2. textures off
  const imageViews = new Set((json.images ?? []).map((i) => i.bufferView));
  if (v.stripTextures) {
    for (const m of json.materials ?? []) {
      delete m.pbrMetallicRoughness?.baseColorTexture;
      delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
      delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    }
    delete json.textures; delete json.images; delete json.samplers;
  }

  // 3. culling: closed meshes one-sided, open primitives get a double-sided clone
  const usedMeshes = [...new Set(json.nodes.filter((n) => n.mesh != null).map((n) => n.mesh))];
  const matsOriginal = json.materials;
  const dsClone = new Map();
  const newMaterials = matsOriginal.map((m) => ({ ...m, doubleSided: m.alphaMode === "BLEND" ? true : false }));
  for (const mi of usedMeshes) {
    for (const prim of json.meshes[mi].primitives) {
      const open = openEdgeCount({ json, bin }, prim);
      if (!open || prim.material == null) continue;
      if (!dsClone.has(prim.material)) {
        dsClone.set(prim.material, newMaterials.length);
        newMaterials.push({ ...matsOriginal[prim.material], name: `${matsOriginal[prim.material].name}__2sided`, doubleSided: true });
      }
      prim.material = dsClone.get(prim.material);
      report.doubleSidedPrims.push(`${json.meshes[mi].name} (${open} open edges)`);
    }
  }
  json.materials = newMaterials;

  // 4. prune unused meshes -> materials -> accessors -> bufferViews
  const meshMap = new Map(usedMeshes.map((m, i) => [m, i]));
  json.nodes.forEach((n) => { if (n.mesh != null) n.mesh = meshMap.get(n.mesh); });
  json.meshes = usedMeshes.map((m) => json.meshes[m]);
  const usedMats = [...new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.material)).filter((x) => x != null))].sort((a, b) => a - b);
  const matMap = new Map(usedMats.map((m, i) => [m, i]));
  json.meshes.forEach((m) => m.primitives.forEach((p) => { if (p.material != null) p.material = matMap.get(p.material); }));
  json.materials = usedMats.map((i) => json.materials[i]);
  const accessorsUsed = new Set();
  json.meshes.forEach((m) => m.primitives.forEach((p) => {
    Object.values(p.attributes).forEach((a) => accessorsUsed.add(a));
    if (p.indices != null) accessorsUsed.add(p.indices);
  }));
  const accList = [...accessorsUsed].sort((a, b) => a - b);
  const accMap = new Map(accList.map((a, i) => [a, i]));
  json.meshes.forEach((m) => m.primitives.forEach((p) => {
    for (const k of Object.keys(p.attributes)) p.attributes[k] = accMap.get(p.attributes[k]);
    if (p.indices != null) p.indices = accMap.get(p.indices);
  }));
  const oldAccessors = json.accessors;
  json.accessors = accList.map((a) => oldAccessors[a]);
  const bvUsed = [...new Set(json.accessors.map((a) => a.bufferView))].filter((b) => b != null && !imageViews.has(b)).sort((a, b) => a - b);
  const bvMap = new Map(bvUsed.map((b, i) => [b, i]));
  const parts = [];
  let offset = 0;
  const oldViews = json.bufferViews;
  json.bufferViews = bvUsed.map((b) => {
    const bv = oldViews[b];
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
    parts.push(bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength));
    const out = { ...bv, byteOffset: offset };
    offset += bv.byteLength;
    return out;
  });
  json.accessors.forEach((a) => { a.bufferView = bvMap.get(a.bufferView); });
  const outBin = Buffer.concat(parts);
  const padded = outBin.length + ((4 - (outBin.length % 4)) % 4);
  json.buffers = [{ byteLength: padded }];
  json.asset = { ...json.asset, extras: { derivedFrom: path.basename(config.source), variant: name, note: v.description } };
  // remove extension declarations that no remaining material uses
  const usedExt = new Set(json.materials.flatMap((m) => Object.keys(m.extensions ?? {})));
  json.extensionsUsed = (json.extensionsUsed ?? []).filter((e) => usedExt.has(e));
  if (!json.extensionsUsed.length) delete json.extensionsUsed;

  const outFile = path.join(root, v.output);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const bytes = writeGlb(outFile, json, outBin);
  return { outFile, bytes, report, nodes: json.nodes.length, meshes: json.meshes.length, materials: json.materials.length };
}

// --------------------------------------------------------------------- main --
const glb = readGlb(sourcePath);
console.log(`source ${config.source}: ${glb.byteLength} B, ${glb.json.nodes.length} nodes`);
for (const [name, v] of Object.entries(config.variants)) {
  const res = buildVariant(name, v, glb);
  console.log(`\n[${name}] -> ${v.output}: ${res.bytes} B, ${res.nodes} nodes, ${res.meshes} meshes, ${res.materials} materials`);
  console.log(`  removed ${res.report.removed.length}: ${res.report.removed.join(", ")}`);
  if (res.report.access) console.log(`  access prototype:\n    ${res.report.access.join("\n    ")}`);
  if (res.report.componentAdditions) console.log(`  approved component additions:\n    ${res.report.componentAdditions.join("\n    ")}`);
  if (res.report.componentEdits) console.log(`  approved component edits:\n    ${res.report.componentEdits.join("\n    ")}`);
  if (res.report.embedded) console.log(`  glass embedded into rails: ${res.report.embedded.join("; ")}`);
  console.log(`  double-sided (open geometry): ${res.report.doubleSidedPrims.join("; ")}`);
}
const manifest = buildSeatManifest(glb.json);
const mf = path.join(root, config.seatManifest);
fs.mkdirSync(path.dirname(mf), { recursive: true });
fs.writeFileSync(mf, JSON.stringify(manifest) + "\n");
console.log(`\nseat manifest -> ${config.seatManifest}: ${manifest.counts.regular} regular + ${manifest.counts.royal} royal`);
