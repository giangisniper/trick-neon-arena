/**
 * Asset-pipeline engine for APPROVED component edits (Task 3.9).
 *
 * scripts/data/component-edits.json holds an ordered list of edit layers:
 *   { "id": "C45-M3-VT01", "label": "why", "approved": "2026-…", "ops": [ {op:"translate",…}, … ] }
 * Layers are applied in order to the web GLB, right after the staircase-prototype step and before pruning, to the exact GLB blocks
 * of the component (resolved through the component registry), using the same maths as the workspace preview (src/workspace/editMath.ts).
 * Nothing here ever touches the original GLB: it only edits the in-memory copy that becomes public/models/arena_rooftop.web.glb.
 *
 * Supported ops: translate · rotate · resize · appearance (colour / emission / opacity / roughness / metalness) · material (named swap) · hide.
 * Topology never changes: hidden / re-materialled blocks keep their 36 index slots (made degenerate in the old primitive) so every
 * component reference stays valid for the following layers.
 */
import path from "node:path";
import { readAccessor } from "./glb.mjs";
import { stateFromOps, transformWorldPoints, localBox, isGeometryIdentity } from "../../src/workspace/editMath.ts";
import { MATERIAL_TUNING } from "../../src/components/arena/materialTuning.ts";
import { draftSolidsLocal, solidsToWorld, solidTriangles } from "../../src/workspace/draft.ts";
import { loadOriginal, collectComponents, assignIds, enrich, SECTORS, ID_SECTORS } from "./components.mjs";

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); };
const hexToRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) throw new Error(`bad colour ${hex}`); const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255); };
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function appendBufferView(state, data, target) {
  const pad = (4 - (state.bin.length % 4)) % 4;
  state.bin = Buffer.concat([state.bin, Buffer.alloc(pad), data]);
  state.json.bufferViews.push({ buffer: 0, byteOffset: state.bin.length - data.length, byteLength: data.length, ...(target ? { target } : {}) });
  return state.json.bufferViews.length - 1;
}


/** Returns the index of a (cached) material derived from `target` with the appearance overrides applied; -1 if nothing would change. */
function deriveMaterial(state, target, srcMat, swapName, a) {
  const def = JSON.parse(JSON.stringify(target)); const baseName = target.name.replace(/__ed_[a-z0-9]+$/, "").replace(/__2sided$/, "");
  def.pbrMetallicRoughness ??= {};
  // bake the runtime tuning of the source material (the arena colours some exported-white materials at load time; a derived material is no longer matched by name)
  const tune = MATERIAL_TUNING[target.name.replace(/__2sided$/, "")];
  if (tune && !/__ed_/.test(target.name)) {
    if (tune.color) { const rgb = hexToRgb(tune.color).map(srgbToLinear); def.pbrMetallicRoughness.baseColorFactor = [...rgb, def.pbrMetallicRoughness.baseColorFactor?.[3] ?? 1]; }
    if (tune.roughness !== undefined) def.pbrMetallicRoughness.roughnessFactor = tune.roughness;
    if (tune.metalness !== undefined) def.pbrMetallicRoughness.metallicFactor = tune.metalness;
    if (tune.minRoughness !== undefined) def.pbrMetallicRoughness.roughnessFactor = Math.max(def.pbrMetallicRoughness.roughnessFactor ?? 1, tune.minRoughness);
    if (tune.emissive !== undefined) { def.extensions ??= {}; const cur = def.extensions.KHR_materials_emissive_strength?.emissiveStrength ?? 1; def.extensions.KHR_materials_emissive_strength = { emissiveStrength: cur * tune.emissive }; }
  }
  if (a.color) { const rgb = hexToRgb(a.color).map(srgbToLinear); def.pbrMetallicRoughness.baseColorFactor = [...rgb, a.opacity ?? def.pbrMetallicRoughness.baseColorFactor?.[3] ?? 1]; }
  else if (a.opacity !== undefined) def.pbrMetallicRoughness.baseColorFactor = [...(def.pbrMetallicRoughness.baseColorFactor ?? [1, 1, 1]).slice(0, 3), a.opacity];
  if (a.opacity !== undefined) def.alphaMode = a.opacity < 1 ? "BLEND" : "OPAQUE";
  if (a.emissive) def.emissiveFactor = hexToRgb(a.emissive).map(srgbToLinear);
  if (a.emissiveIntensity !== undefined) { def.extensions ??= {}; def.extensions.KHR_materials_emissive_strength = { emissiveStrength: a.emissiveIntensity }; }
  if (a.roughness !== undefined) def.pbrMetallicRoughness.roughnessFactor = a.roughness;
  if (a.metalness !== undefined) def.pbrMetallicRoughness.metallicFactor = a.metalness;
  if (Object.keys(a).length === 0 && target === srcMat) return -1;
  def.name = `${swapName && !Object.keys(a).length ? target.name : baseName + "__ed_" + hash(JSON.stringify({ m: swapName, a }))}`;
  let mi = state.json.materials.findIndex((m) => m.name === def.name);
  if (mi < 0) { state.json.materials.push(def); mi = state.json.materials.length - 1; if (def.extensions?.KHR_materials_emissive_strength) (state.json.extensionsUsed ??= []).includes("KHR_materials_emissive_strength") || state.json.extensionsUsed.push("KHR_materials_emissive_strength"); }
  return mi;
}

/**
 * Approved NEW components (Task 3.10): scripts/data/component-edits.json -> "additions": [ { id, key, kind, type, sector, pos, rot, size, params, material, appearance } ].
 * Each becomes one node "Added_<ID>" (flat-shaded closed hexahedra, outward winding) appended to the web GLB. The id must already exist
 * in the registry (issued by scripts/register-additions.mjs when the draft is approved).
 */
export function applyComponentAdditions(json, bin, additions, { report }) {
  const state = { json, bin };
  const log = (report.componentAdditions ??= []);
  for (const d of additions) {
    if (!d.id) throw new Error(`addition ${d.key}: no permanent id (run scripts/register-additions.mjs after approval)`);
    if (json.nodes.some((n) => n.name === `Added_${d.id}`)) throw new Error(`addition ${d.id} already exists in the GLB`);
    const angle = SECTORS[d.sector]?.angle; if (angle === undefined) throw new Error(`addition ${d.id}: unknown sector ${d.sector}`);
    const solids = solidsToWorld(draftSolidsLocal(d), angle);
    const byMat = new Map();
    for (const so of solids) { const { pos, nor } = solidTriangles(so); const e = byMat.get(so.material) ?? byMat.set(so.material, { pos: [], nor: [] }).get(so.material); e.pos.push(...pos); e.nor.push(...nor); }
    const primitives = [];
    for (const [matName, e] of byMat) {
      const target = json.materials.find((m) => m.name === matName); if (!target) throw new Error(`addition ${d.id}: material ${matName} does not exist`);
      const mi = deriveMaterial(state, target, target, null, d.appearance ?? {});
      const material = mi < 0 ? json.materials.indexOf(target) : mi;
      const n = e.pos.length / 3; if (n > 65535) throw new Error(`addition ${d.id}: too many vertices`);
      // 36 vertices per solid, 3 per triangle: indices are consecutive
      const pos = Float32Array.from(e.pos), nor = Float32Array.from(e.nor), idx = Uint16Array.from({ length: n }, (_, i) => i);
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], pos[i + a]); mx[a] = Math.max(mx[a], pos[i + a]); }
      const bvP = appendBufferView(state, Buffer.from(pos.buffer), 34962), bvN = appendBufferView(state, Buffer.from(nor.buffer), 34962), bvI = appendBufferView(state, Buffer.from(idx.buffer), 34963);
      json.accessors.push({ bufferView: bvP, componentType: 5126, count: n, type: "VEC3", min: mn, max: mx }); const aP = json.accessors.length - 1;
      json.accessors.push({ bufferView: bvN, componentType: 5126, count: n, type: "VEC3" }); const aN = json.accessors.length - 1;
      json.accessors.push({ bufferView: bvI, componentType: 5123, count: n, type: "SCALAR" }); const aI = json.accessors.length - 1;
      primitives.push({ attributes: { POSITION: aP, NORMAL: aN }, indices: aI, material, mode: 4 });
    }
    json.meshes.push({ name: `Added_${d.id}`, primitives });
    json.nodes.push({ name: `Added_${d.id}`, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
    log.push(`${d.id} — ${d.label ?? d.kind}: ${solids.length} solid(s)`);
  }
  return state.bin;
}

export function applyComponentEdits(json, bin, edits, { root, manifest, report, registryPath }) {
  const orig = loadOriginal(root);
  const web = { json, bin };
  const comps = collectComponents({ orig, web, manifest }, ID_SECTORS);
  assignIds(comps, registryPath ?? path.join(root, "scripts/data/component-registry.json"), { dryRun: true });
  enrich(comps, { web });
  const byId = new Map(comps.map((c) => [c.id, c]));
  const state = { json, bin };
  const log = (report.componentEdits ??= []);
  const materialLayer = new Set();

  const blockRefs = (c) => {
    if (c.kind === "seat") throw new Error(`${c.id} is a seat: protected, cannot be edited`);
    const refs = c.kind === "prototype" || c.kind === "added" ? c.blocks : c.web?.present && c.web.node ? [{ node: c.web.node, nodeIndex: c.web.nodeIndex, primitive: c.web.primitive, block: c.web.block }] : [];
    if (!refs.length) throw new Error(`${c.id} has no geometry in the rooftop GLB (${c.webStatus})`);
    return refs;
  };

  for (const layer of edits) {
    const c = byId.get(layer.id);
    if (!c) throw new Error(`component edit: unknown id ${layer.id}`);
    const s = stateFromOps(layer.ops ?? []);
    if (s.hidden || s.material || Object.keys(s.appearance).length) { if (materialLayer.has(c.id)) throw new Error(`${c.id}: only one layer per component may change material / appearance / visibility — merge them`); materialLayer.add(c.id); }
    const refs = blockRefs(c);
    // ---- gather the 24 vertices of every block
    const items = refs.map((r) => {
      const node = state.json.nodes[r.nodeIndex];
      if (node.matrix || node.translation || node.rotation || node.scale) throw new Error(`${c.id}: node ${node.name} has its own transform (unsupported)`);
      const prim = state.json.meshes[node.mesh].primitives[r.primitive];
      const idxAcc = state.json.accessors[prim.indices], idx = readAccessor(state, prim.indices);
      const verts = [...new Set(idx.slice(r.block * 36, r.block * 36 + 36))];
      return { r, node, prim, idxAcc, idx, verts, posAcc: state.json.accessors[prim.attributes.POSITION], norAcc: prim.attributes.NORMAL != null ? state.json.accessors[prim.attributes.NORMAL] : null };
    });
    const loc = (acc) => { const bv = state.json.bufferViews[acc.bufferView]; return { base: (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0), stride: bv.byteStride ?? 12 }; };
    // ---- geometry
    if (!isGeometryIdentity(s)) {
      const world = [];
      for (const it of items) { const { base, stride } = loc(it.posAcc); for (const v of it.verts) for (let a = 0; a < 3; a++) world.push(state.bin.readFloatLE(base + v * stride + a * 4)); }
      const angle = SECTORS[c.sector].angle, box = localBox(world, angle), out = transformWorldPoints(world, angle, box, s);
      let k = 0;
      for (const it of items) {
        const { base, stride } = loc(it.posAcc);
        for (const v of it.verts) for (let a = 0; a < 3; a++) state.bin.writeFloatLE(out[k++], base + v * stride + a * 4);
        // flat face normals of this block (24 own vertices, one face each)
        if (it.norAcc) {
          const nl = loc(it.norAcc), P = (v) => [0, 1, 2].map((a) => state.bin.readFloatLE(base + v * stride + a * 4));
          for (let t = it.r.block * 12; t < it.r.block * 12 + 12; t++) {
            const [a, b, d] = [it.idx[3 * t], it.idx[3 * t + 1], it.idx[3 * t + 2]], pa = P(a), pb = P(b), pd = P(d);
            const e1 = pb.map((x, i) => x - pa[i]), e2 = pd.map((x, i) => x - pa[i]);
            const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], len = Math.hypot(...n) || 1;
            for (const v of [a, b, d]) for (let q = 0; q < 3; q++) state.bin.writeFloatLE(n[q] / len, nl.base + v * (state.json.bufferViews[it.norAcc.bufferView].byteStride ?? 12) + q * 4);
          }
        }
      }
      for (const acc of new Set(items.map((it) => it.posAcc))) { // refresh accessor min/max
        const { base, stride } = loc(acc), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < acc.count; v++) for (let a = 0; a < 3; a++) { const x = state.bin.readFloatLE(base + v * stride + a * 4); mn[a] = Math.min(mn[a], x); mx[a] = Math.max(mx[a], x); }
        acc.min = mn; acc.max = mx;
      }
    }
    // ---- hide: degenerate the block's index slots
    const degenerate = (it) => {
      const bv = state.json.bufferViews[it.idxAcc.bufferView], size = it.idxAcc.componentType === 5125 ? 4 : 2, base = (bv.byteOffset ?? 0) + (it.idxAcc.byteOffset ?? 0);
      for (let i = 0; i < 36; i++) { const o = base + (it.r.block * 36 + i) * size; size === 4 ? state.bin.writeUInt32LE(it.verts[0], o) : state.bin.writeUInt16LE(it.verts[0], o); }
    };
    if (s.hidden) items.forEach(degenerate);
    // ---- material / appearance: move the blocks into a primitive with the derived material (same vertices, new index accessor)
    else if (s.material || Object.keys(s.appearance).length) {
      const groups = new Map();
      for (const it of items) { const k = `${it.r.nodeIndex}|${it.r.primitive}`; (groups.get(k) ?? groups.set(k, []).get(k)).push(it); }
      for (const list of groups.values()) {
        const it0 = list[0], srcMat = state.json.materials[it0.prim.material];
        let target = srcMat;
        if (s.material) { target = state.json.materials.find((m) => m.name === s.material); if (!target) throw new Error(`${c.id}: material ${s.material} does not exist`); }
        const mi = deriveMaterial(state, target, srcMat, s.material, s.appearance);
        if (mi < 0) continue;
        const size = it0.idxAcc.componentType === 5125 ? 4 : 2, arr = size === 4 ? new Uint32Array(list.length * 36) : new Uint16Array(list.length * 36);
        list.forEach((it, j) => { for (let i = 0; i < 36; i++) arr[j * 36 + i] = it.idx[it.r.block * 36 + i]; });
        const bvI = appendBufferView(state, Buffer.from(arr.buffer), 34963);
        state.json.accessors.push({ bufferView: bvI, componentType: it0.idxAcc.componentType, count: arr.length, type: "SCALAR" });
        state.json.meshes[it0.node.mesh].primitives.push({ attributes: { ...it0.prim.attributes }, indices: state.json.accessors.length - 1, material: mi, mode: 4 });
        list.forEach(degenerate);
      }
    }
    log.push(`${layer.id}${layer.label ? ` — ${layer.label}` : ""}: ${c.desc} · ${refs.length} block(s)`);
  }
  return state.bin;
}
