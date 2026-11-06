/**
 * Architectural component identification (Task 3.8).
 *
 *   ID = SECTOR-MICROSECTOR-TYPE-NUMBER   e.g. C45-M3-VT01
 *
 * A COMPONENT is the smallest independently editable architectural unit:
 *   - original geometry: ONE box block (12 triangles) of a structural GLB node (e.g. one deck block of T2_Gradoni, one glass panel);
 *   - generated geometry (staircase prototype): one logical group of blocks sharing a pipeline tag (e.g. one step = body + tread plate);
 *   - seats: one seat node (its component keeps the existing seat id).
 * Numbers come from a persistent registry (scripts/data/component-registry.json): an ID, once issued, is never reused or renumbered.
 *
 * Directions: all local axes are given as seen by a spectator standing in the pit looking OUTWARD at the stand:
 *   u = away from the pit (back), t = to the RIGHT (+t) / LEFT (-t), y = up.
 */
import fs from "node:fs";
import path from "node:path";
import { readGlb, readAccessor } from "./glb.mjs";
import { MICRO, classify, SEAT_TIER, isPrototype } from "./microsectors.mjs";

export const SECTORS = {
  S00: { k: 0, angle: 0, label: "Side A · 0°" },
  C45: { k: 1, angle: 45, label: "Corner A · 45°" },
  S90: { k: 2, angle: 90, label: "Side B · 90° (unique)" },
  C135: { k: 3, angle: 135, label: "Corner A · 135°" },
  S180: { k: 4, angle: 180, label: "Side A · 180°" },
  C225: { k: 5, angle: 225, label: "Corner B · 225°" },
  R270: { k: 6, angle: 270, label: "Royal stand + tunnel · 270° (excluded)" },
  C315: { k: 7, angle: 315, label: "Corner B · 315°" },
};
export const SECTOR_BY_K = Object.fromEntries(Object.entries(SECTORS).map(([c, s]) => [s.k, c]));
/** Sectors that receive IDs (the Royal stand is excluded). */
export const ID_SECTORS = ["C45", "S00"];
export const TYPES = {
  RG: "Railing (posts / frame)", PA: "Parapet", CR: "Handrail", MV: "Vertical wall", MO: "Horizontal wall / slab", PV: "Floor / deck",
  SC: "Staircase / steps", PL: "Landing", CL: "Column / pillar", TR: "Beam / structural support", VT: "Glass panel", CP: "Canopy / roof",
  NE: "Neon / lighting", PO: "Door / opening", SE: "Seat",
};
/** Microsector boundaries (sector-local metres). */
const U_BOUNDS = [[10.2, 1], [11.3, 2], [14.7, 4], [16.6, 5], [18.1, 6]]; // plane u, lower microsector id (the upper one is id+1)

const R3 = (v) => Math.round(v * 1000) / 1000;
const frameOf = (angle) => { const a = (angle * Math.PI) / 180, ux = Math.cos(a), uz = Math.sin(a); return { toLocal: (x, y, z) => [x * ux + z * uz, x * -uz + z * ux, y], toWorld: (u, t, y) => [u * ux - t * uz, y, u * uz + t * ux] }; };
const sectorOfXZ = (x, z) => Math.round((((Math.atan2(z, x) * 180) / Math.PI + 360) % 360) / 45) % 8;
const bboxOf = (pts) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of pts) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } return { lo, hi }; };

/** Reads all 36-index box blocks of every primitive of a node. */
function readNodeBlocks(g, nodeIndex) {
  const node = g.json.nodes[nodeIndex];
  const mesh = g.json.meshes[node.mesh];
  const out = [];
  mesh.primitives.forEach((prim, pi) => {
    if (prim.indices == null) return;
    const pos = readAccessor(g, prim.attributes.POSITION), idx = readAccessor(g, prim.indices);
    if (idx.length % 36) return;
    const use = new Map(); // vertex -> number of blocks using it
    const blocks = [];
    for (let b = 0; b < idx.length / 36; b++) {
      const vs = new Set(); for (let i = b * 36; i < b * 36 + 36; i++) vs.add(idx[i]);
      for (const v of vs) use.set(v, (use.get(v) ?? 0) + 1);
      blocks.push({ b, verts: [...vs] });
    }
    for (const bl of blocks) {
      bl.pts = bl.verts.map((v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]);
      bl.independent = bl.verts.every((v) => use.get(v) === 1);
    }
    out.push({ prim: pi, material: g.json.materials[prim.material]?.name ?? null, blocks, posAccessor: prim.attributes.POSITION, idxAccessor: prim.indices });
  });
  return { node, nodeIndex, meshIndex: node.mesh, meshName: mesh.name, prims: out };
}

/** Type of an ORIGINAL block from its node (and, for thin bars, its shape). */
function originalType(name, dims) {
  const [du, dt, dy] = dims;
  if (/^Vetro_T\d_Telaio$/.test(name)) return "CR";
  if (/^Vetro_T\d$/.test(name)) return "VT";
  if (/Neon/.test(name)) return "NE";
  if (/^T\d_Gradoni$/.test(name) || name === "T1T2_Raccordo" || name === "Camminamento_Finale") return "PV";
  if (/^T\d_Scale$/.test(name)) return "SC";
  if (/^T\d_Pilastri/.test(name)) return "CL";
  if (/^T\d_Sbalzo$/.test(name)) return "MO";
  if (/^T\d_ParetiFondo$/.test(name) || name === "Parete_Esterna") return "MV";
  if (name === "T4_Tettoia") return "CP";
  if (name === "Ringhiere_T1") return Math.max(du, dt) > 1 && dy < 0.1 ? "CR" : "RG";
  return "MV";
}
const NODE_LABEL = {
  T1_Gradoni: "T1 deck block", T2_Gradoni: "T2 deck block", T3_Gradoni: "T3 deck block", T4_Gradoni: "T4 deck block",
  T1_Scale: "T1 aisle step block", T2_Scale: "T2 aisle step block", T3_Scale: "T3 aisle step block", T4_Scale: "T4 aisle step block",
  T1T2_Raccordo: "T1–T2 raccordo platform block", T2_Pilastri: "T2 pilaster (column)", T2_Pilastri_FrontCut: "T2 pilaster front cut", T3_Pilastri: "T3 pilaster", T4_Pilastri: "T4 pilaster",
  T3_Sbalzo: "T3 cantilever slab block", T4_Sbalzo: "T4 cantilever slab block", T2_ParetiFondo: "T2 rear wall panel", T3_ParetiFondo: "T3 rear wall panel", T4_ParetiFondo: "T4 rear wall panel",
  T4_Tettoia: "T4 canopy block", Vetro_T2: "T2 front glass panel", Vetro_T3: "T3 front glass panel", Vetro_T4: "T4 front glass panel",
  Vetro_T2_Telaio: "T2 glass top rail", Vetro_T3_Telaio: "T3 glass top rail", Vetro_T4_Telaio: "T4 glass top rail",
  Ringhiere_T1: "T1 front railing part", T1_Neon_Fronte_pink: "T1 front-edge neon strip", T2_Neon_Fronte_pink: "T2 front-edge neon strip", T3_Neon_Fronte_cyan: "T3 front-edge neon strip", T4_Neon_Fronte_cyan: "T4 front-edge neon strip",
  T1_Neon_Scale_cyan: "T1 aisle-step neon strip", T2_Neon_Scale_cyan: "T2 aisle-step neon strip", T3_Neon_Scale_cyan: "T3 aisle-step neon strip", T4_Neon_Scale_cyan: "T4 aisle-step neon strip",
  T2_Neon_Pilastro_pink: "T2 pilaster neon strip", T2_Neon_Pilastro_FrontCut: "T2 pilaster front-cut neon strip", T3_Neon_Pilastro_cyan: "T3 pilaster neon strip", T4_Neon_Pilastro_cyan: "T4 pilaster neon strip", T4_Neon_Tettoia_cyan: "T4 canopy neon strip", Camminamento_Finale: "T4 catwalk (gallery) slab", Parete_Esterna: "outer wall segment",
};
const TAG_LABEL = {
  "PO|door": "T4 door opening (lintel + sill)", "NE|door:frame": "door LED frame", "NE|gate:frame": "gate LED frame (both faces)",
  "MV|gate:pierL": "outer gate pier, left", "MV|gate:pierR": "outer gate pier, right", "MV|gate:sill": "outer gate sill block", "MV|gate:lintel": "outer gate lintel",
  "NE|catwalk:inner": "catwalk LED edge, inner", "NE|catwalk:outer": "catwalk LED edge, outer",
  "PL|extlanding": "exterior landing slab (2.2 × 2.2 m)", "NE|extlanding": "exterior landing LED edge", "PL|ext:lower": "exterior stair lower landing", "NE|ext:lower": "exterior stair lower landing LED",
  "NE|ext:nosing": "exterior stair nosing LEDs", "TR|ext:fascia": "exterior stair fascia / stringer", "RG|ext:flight": "exterior stair rail posts", "CR|ext:flight": "exterior stair handrail", "RG|ext:lower": "exterior lower landing rail post", "CR|ext:lower": "exterior lower landing handrail",
  "PL|T4slab": "T4 floor slab in front of the door",
};
const FLIGHT = { F1: "flight 1 (T1→T2)", F2: "flight 2 (T2→T3)", F3: "flight 3 (T3→T4)" };
function tagLabel(tag) {
  if (TAG_LABEL[tag]) return TAG_LABEL[tag];
  const [type, key] = tag.split("|"); const p = key.split(":");
  const side = (s) => (s === "L" ? "left" : s === "R" ? "right" : s === "O" ? "outer" : s);
  if (/^F\d$/.test(p[0])) {
    const f = FLIGHT[p[0]];
    if (type === "SC") return `${f} step ${p[1]}`;
    if (type === "NE" && p[1] === "nosing") return `${f} illuminated nosings (all steps)`;
    if (type === "NE") return `${f} handrail LED strip, ${side(p[2])}`;
    if (type === "TR") return `${f} side stringer, ${side(p[1])}`;
    if (type === "RG") return `${f} rail posts, ${side(p[1])}`;
    if (type === "CR") return `${f} handrail, ${side(p[1])}`;
    if (type === "VT") return `${f} glass panel ${p[2]}, ${side(p[1])}`;
  }
  if (p[0] === "wing") return `T2 landing floor wing, ${side(p[1])}`;
  if (p[0] === "coaming") return `${p[1]} slab-opening coaming, ${side(p[2])}${type === "NE" ? " LED strip" : ""}`;
  if (/^G\d$/.test(p[0])) return `T4 trench deck guard ${p[0]} ${type === "RG" ? "posts" : type === "CR" ? "handrail" : type === "VT" ? `glass ${p[2]}` : "LED"}, ${side(p[1])}`;
  if (p[0] === "front" || p[0] === "filler") return `${p[1]} front ${p[0] === "filler" ? "filler bay" : "glass run"} ${type === "RG" ? "posts" : type === "CR" ? "top rail" : `glass bay ${p[3]}`}, ${side(p[2])}`;
  if (p[0] === "ext") return `exterior stair ${type === "SC" ? "step " + p[1] : p[1]}`;
  if (p[0] === "extlanding") return `exterior landing ${type === "RG" ? "rail posts" : "handrail"}, ${side(p[1])}`;
  return tag;
}

const sideWord = (t) => (Math.abs(t) < 0.25 ? "centre" : t > 0 ? "right" : "left");

export const loadOriginal = (root) => readGlb(path.join(root, "public/models/arena_trick_neon.glb"));
/** Loads everything needed to build the catalogue. */
export function loadSources(root) {
  const orig = loadOriginal(root);
  const web = readGlb(path.join(root, "public/models/arena_rooftop.web.glb"));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "scripts/generated/access-components.manifest.json"), "utf8"));
  return { orig, web, manifest };
}

/** Builds the full (unnumbered) component list for the given sectors from the three sources. */
export function collectComponents({ orig, web, manifest }, sectorCodes = ID_SECTORS) {
  const comps = [];
  const want = new Set(sectorCodes.map((c) => SECTORS[c].k));
  const nodeIndexWeb = new Map(web.json.nodes.map((n, i) => [n.name, i]));
  const webCache = new Map();
  const webBlocks = (name) => { if (!webCache.has(name)) webCache.set(name, nodeIndexWeb.has(name) && web.json.nodes[nodeIndexWeb.get(name)].mesh != null ? readNodeBlocks(web, nodeIndexWeb.get(name)) : null); return webCache.get(name); };

  // ---------------- original structural blocks
  orig.json.nodes.forEach((n, ni) => {
    if (n.mesh == null || /^(T\d|ROYAL)-/.test(n.name)) return;
    const rb = readNodeBlocks(orig, ni);
    if (!rb.prims.length) return;
    for (const P of rb.prims) for (const bl of P.blocks) {
      const c = [0, 1, 2].map((a) => bl.pts.reduce((s, q) => s + q[a], 0) / bl.pts.length);
      if (Math.hypot(c[0], c[2]) < 7) continue;
      const k = sectorOfXZ(c[0], c[2]); if (!want.has(k)) continue;
      const code = SECTOR_BY_K[k], F = frameOf(SECTORS[code].angle);
      const lp = bl.pts.map((q) => F.toLocal(...q)); const bb = bboxOf(lp), lc = [0, 1, 2].map((a) => (bb.lo[a] + bb.hi[a]) / 2);
      if (Math.abs(lc[1]) > lc[0] * Math.tan(Math.PI / 8) + 0.6) continue;
      const mi = classify(n.name, lc[0], lc[1], lc[2]); if (!mi) continue;
      const dims = [0, 1, 2].map((a) => bb.hi[a] - bb.lo[a]);
      comps.push({
        kind: "original", sector: code, micro: mi, type: originalType(n.name, dims),
        node: n.name, nodeIndex: ni, meshIndex: rb.meshIndex, primitive: P.prim, block: bl.b, material: P.material, independent: bl.independent,
        local: { lo: bb.lo, hi: bb.hi }, ptsLocal: lp, desc: `${NODE_LABEL[n.name] ?? n.name}, ${sideWord(lc[1])} of the aisle (t ${(Math.round(bb.lo[1] * 100) / 100).toFixed(2)}…${(Math.round(bb.hi[1] * 100) / 100).toFixed(2)})`,
        fp: `o|${n.name}|${code}|${[...bb.lo, ...bb.hi].map((v) => Math.round(v * 1000)).join(",")}`,
      });
    }
  });

  // ---------------- prototype (generated) groups, from the pipeline tag manifest
  const groups = new Map();
  for (const m of manifest) {
    const sm = /_(45|0)(?=_|$)/.exec(m.node); if (!sm) continue;
    const code = sm[1] === "45" ? "C45" : "S00"; if (!want.has(SECTORS[code].k)) continue;
    const wb = webBlocks(m.node); const P = wb.prims[m.prim]; const bl = P.blocks[m.block];
    const F = frameOf(SECTORS[code].angle);
    const key = `${code}|${m.tag}`;
    const g = groups.get(key) ?? groups.set(key, { code, tag: m.tag, blocks: [], pts: [], nodes: new Set(), mats: new Set(), indep: true }).get(key);
    g.blocks.push({ node: m.node, nodeIndex: wb.nodeIndex, meshIndex: wb.meshIndex, primitive: m.prim, block: m.block });
    g.nodes.add(m.node); g.mats.add(P.material); g.indep &&= bl.independent;
    for (const q of bl.pts) g.pts.push(F.toLocal(...q));
  }
  for (const g of groups.values()) {
    const bb = bboxOf(g.pts), lc = [0, 1, 2].map((a) => (bb.lo[a] + bb.hi[a]) / 2), type = g.tag.split("|")[0];
    const first = [...g.nodes][0];
    const mi = classify(first, lc[0], lc[1], lc[2]) || 7;
    comps.push({
      kind: "prototype", sector: g.code, micro: mi, type, node: [...g.nodes].join(" + "), blocks: g.blocks, material: [...g.mats].join(" + "), independent: g.indep,
      local: { lo: bb.lo, hi: bb.hi }, ptsLocal: g.pts, desc: tagLabel(g.tag), tag: g.tag, fp: `p|${g.code}|${g.tag}`,
    });
  }

  // ---------------- approved additions (Task 3.10): nodes "Added_<ID>" of the web GLB, one component each
  const addFile = path.join(path.dirname(new URL(import.meta.url).pathname), "../data/component-edits.json");
  const additions = fs.existsSync(addFile) ? JSON.parse(fs.readFileSync(addFile, "utf8")).additions ?? [] : [];
  web.json.nodes.forEach((n, ni) => {
    const m = /^Added_((S00|C45|S90|C135|S180|C225|C315)-M([1-7])-([A-Z]{2})(\d+))$/.exec(n.name); if (!m || !want.has(SECTORS[m[2]].k)) return;
    const code = m[2], F = frameOf(SECTORS[code].angle), rb = readNodeBlocks(web, ni), pts = [], blocks = [], mats = new Set();
    for (const P of rb.prims) { mats.add(P.material); for (const bl of P.blocks) { blocks.push({ node: n.name, nodeIndex: ni, meshIndex: rb.meshIndex, primitive: P.prim, block: bl.b }); for (const q of bl.pts) pts.push(F.toLocal(...q)); } }
    if (!blocks.length) return;
    const bb = bboxOf(pts), add = additions.find((a) => a.id === m[1]);
    comps.push({ kind: "added", sector: code, micro: +m[3], type: m[4], node: n.name, blocks, material: [...mats].join(" + "), independent: true, local: { lo: bb.lo, hi: bb.hi }, ptsLocal: pts, desc: add?.label ? `${add.label} (added)` : `added ${TYPES[m[4]] ?? m[4]}`, fp: `a|${m[1]}`, tag: `added:${add?.key ?? m[1]}` });
  });

  // ---------------- seats
  orig.json.nodes.forEach((n, ni) => {
    const m = /^(T\d)-/.exec(n.name); if (!m || !n.translation || n.mesh == null) return;
    const [x, y, z] = n.translation; const k = sectorOfXZ(x, z); if (!want.has(k)) return;
    const code = SECTOR_BY_K[k], F = frameOf(SECTORS[code].angle), l = F.toLocal(x, y, z);
    const mesh = orig.json.meshes[n.mesh];
    const acc = orig.json.accessors[mesh.primitives[0].attributes.POSITION];
    const half = [0, 1, 2].map((a) => [acc.min[a], acc.max[a]]);
    comps.push({
      kind: "seat", sector: code, micro: SEAT_TIER[m[1]], type: "SE", node: n.name, nodeIndex: ni, meshIndex: n.mesh, primitive: 0, material: orig.json.materials[mesh.primitives[0].material]?.name,
      independent: true, local: { lo: [l[0] - 0.35, l[1] - 0.3, l[2]], hi: [l[0] + 0.35, l[1] + 0.3, l[2] + 1.0] }, ptsLocal: [], seatPos: l,
      desc: `seat ${n.name}, ${sideWord(l[1])} of the aisle`, fp: `s|${n.name}`, seatId: n.name, meshBox: half, rotation: n.rotation ?? [0, 0, 0, 1],
    });
  });
  return comps;
}

/** Facts derived once the numbering is known. */
export function enrich(comps, sources) {
  const { web } = sources;
  const nodeIndexWeb = new Map(web.json.nodes.map((n, i) => [n.name, i]));
  const webCache = new Map();
  const wb = (name) => { if (!webCache.has(name)) webCache.set(name, nodeIndexWeb.has(name) && web.json.nodes[nodeIndexWeb.get(name)].mesh != null ? readNodeBlocks(web, nodeIndexWeb.get(name)) : null); return webCache.get(name); };
  for (const c of comps) {
    const F = frameOf(SECTORS[c.sector].angle);
    const { lo, hi } = c.local, ctr = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
    c.center = ctr.map(R3); c.dims = [0, 1, 2].map((a) => R3(hi[a] - lo[a]));
    const wpts = [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [lo[0], hi[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [lo[0], hi[1], hi[2]], [hi[0], hi[1], hi[2]]].map((p) => F.toWorld(...p));
    const wb2 = bboxOf(wpts); c.worldBox = { lo: wb2.lo.map(R3), hi: wb2.hi.map(R3) }; c.worldCenter = F.toWorld(...ctr).map(R3);
    c.yawDeg = SECTORS[c.sector].angle;
    // pitch (sloped hexahedra: stringers, rails, glass of the flights): slope of the highest-vs-lowest top points along u
    if (c.kind !== "seat" && c.ptsLocal.length) { const top = c.ptsLocal.filter((p) => p[2] > hi[2] - 0.05); const a = Math.min(...top.map((p) => p[0])), b = Math.max(...top.map((p) => p[0])); if (b - a > 0.2) { const ya = top.filter((p) => Math.abs(p[0] - a) < 0.02).map((p) => p[2]), yb = top.filter((p) => Math.abs(p[0] - b) < 0.02).map((p) => p[2]); if (ya.length && yb.length) c.pitchDeg = R3((Math.atan2(Math.max(...yb) - Math.max(...ya), b - a) * 180) / Math.PI); } }
    if (c.kind === "seat") { c.position = { world: [], local: c.seatPos.map(R3) }; }
    c.crosses = [];
    if (c.kind !== "seat") {
      for (const [u, below] of U_BOUNDS) if (lo[0] < u - 0.02 && hi[0] > u + 0.02) for (const m of [below, below + 1]) if (m !== c.micro && !c.crosses.includes(m)) c.crosses.push(m);
      if (hi[0] > 13.2 && lo[0] < 14.7 && lo[2] < 4.68 && hi[2] > 4.72) for (const m of [3, 4]) if (m !== c.micro && !c.crosses.includes(m)) c.crosses.push(m);
    }
    c.shared = c.crosses.length > 0;
    c.protected = c.kind === "seat";
  }
  // status in the web (rooftop) variant for ORIGINAL components: identical block present? modified? removed?
  const byNode = new Map();
  for (const c of comps) if (c.kind === "original") (byNode.get(c.node) ?? byNode.set(c.node, []).get(c.node)).push(c);
  for (const [name, list] of byNode) {
    const w = wb(name);
    for (const c of list) {
      c.web = { present: false };
      if (!w) { c.webStatus = "node absent from the rooftop variant"; continue; }
      const F = frameOf(SECTORS[c.sector].angle);
      let best = null;
      for (const P of w.prims) for (const bl of P.blocks) {
        const lp = bl.pts.map((q) => F.toLocal(...q)); const bb = bboxOf(lp);
        const d = Math.max(...[0, 1, 2].map((a) => Math.max(Math.abs(bb.lo[a] - c.local.lo[a]), Math.abs(bb.hi[a] - c.local.hi[a]))));
        if (d < 0.025 && (!best || d < best.d)) best = { d, prim: P.prim, block: bl.b, independent: bl.independent, material: P.material };
      }
      if (best) { c.web = { present: true, node: name, nodeIndex: w.nodeIndex, meshIndex: w.meshIndex, primitive: best.prim, block: best.block, material: best.material }; c.webStatus = best.d < 0.001 ? "unchanged" : `modified by the pipeline (max ${Math.round(best.d * 1000)} mm; glass tops embedded 20 mm into the rail)`; c.independentWeb = best.independent; }
      else c.webStatus = "removed in the rooftop variant (replaced by the staircase prototype)";
    }
  }
  for (const c of comps) if (c.kind === "prototype") { c.web = { present: true, blocks: c.blocks }; c.webStatus = "generated by the pipeline"; }
  for (const c of comps) if (c.kind === "added") { c.web = { present: true, blocks: c.blocks }; c.webStatus = "added component (approved addition, built by the pipeline)"; }
  for (const c of comps) if (c.kind === "seat") { c.web = { present: true, node: c.node }; c.webStatus = "unchanged (instanced at runtime, ids fixed by the seat manifest)"; }
  // adjacency (bounding boxes touching within 5 mm), same sector; seats summarised on the deck that carries them
  const tol = 0.005;
  const bySector = new Map(); for (const c of comps) (bySector.get(c.sector) ?? bySector.set(c.sector, []).get(c.sector)).push(c);
  for (const list of bySector.values()) {
    const solids = list.filter((c) => c.kind !== "seat");
    for (const c of solids) {
      c.adjacent = solids.filter((o) => o !== c && o.id && [0, 1, 2].every((a) => c.local.lo[a] <= o.local.hi[a] + tol && o.local.lo[a] <= c.local.hi[a] + tol)).map((o) => o.id).sort();
      c.seatsOn = list.filter((s) => s.kind === "seat" && s.seatPos[2] > c.local.hi[2] - 0.03 && s.seatPos[2] < c.local.hi[2] + 0.03 && s.seatPos[0] >= c.local.lo[0] - 0.05 && s.seatPos[0] <= c.local.hi[0] + 0.05 && s.seatPos[1] >= c.local.lo[1] - 0.05 && s.seatPos[1] <= c.local.hi[1] + 0.05).map((s) => s.id).sort();
    }
    for (const s of list.filter((c) => c.kind === "seat")) s.adjacent = [];
  }
  // editability
  for (const c of comps) {
    if (c.kind === "seat") { c.editable = { independent: true, how: "separate GLB node: protected — position, rotation and id must not change (Seat Explorer depends on them)" }; continue; }
    const ok = c.independent && (c.kind !== "original" || c.independentWeb !== false);
    c.editable = {
      independent: ok,
      how: c.kind === "added" ? "approved added component: edit its entry in scripts/data/component-edits.json (additions) or add an edit layer"
        : c.kind === "prototype"
        ? `generated by scripts/lib/access-prototype.mjs: edit its parameters (tag ${c.tag}); ${c.blocks.length} block(s), vertices not shared with other components`
        : ok ? "its own 8 vertices (box block) inside the shared mesh: can be moved/resized/re-materialled without touching any other component"
        : "vertices are shared with a neighbouring block: separate them first (duplicate the shared vertices) before editing",
    };
  }
  return comps;
}

/** Persistent registry: fingerprint -> id, never reusing a number. */
export function assignIds(comps, registryPath, { dryRun = false } = {}) {
  const reg = fs.existsSync(registryPath) ? JSON.parse(fs.readFileSync(registryPath, "utf8")) : { schema: 1, issued: "2025-task-3.8", counters: {}, components: {} };
  const byFp = new Map(Object.entries(reg.components).map(([id, v]) => [v.fp, id]));
  const fresh = [];
  const order = (c) => [c.local.lo[0] + c.local.hi[0], c.local.lo[1] + c.local.hi[1], c.local.lo[2] + c.local.hi[2]];
  const todo = comps.filter((c) => !byFp.has(c.fp)).sort((a, b) => (a.sector + a.micro + a.type).localeCompare(b.sector + b.micro + b.type) || order(a)[0] - order(b)[0] || order(a)[1] - order(b)[1] || order(a)[2] - order(b)[2] || a.fp.localeCompare(b.fp));
  for (const c of todo) {
    const key = `${c.sector}-M${c.micro}-${c.type}`;
    const n = (reg.counters[key] ?? 0) + 1; reg.counters[key] = n;
    const id = `${key}${String(n).padStart(2, "0")}`;
    reg.components[id] = { fp: c.fp, type: c.type, status: "active", sector: c.sector, micro: c.micro };
    byFp.set(c.fp, id); fresh.push(id);
  }
  const present = new Set();
  for (const c of comps) { c.id = byFp.get(c.fp); present.add(c.id); }
  const scope = new Set(comps.map((c) => c.sector));
  for (const [id, v] of Object.entries(reg.components)) if (scope.has(v.sector)) v.status = present.has(id) ? "active" : "retired"; // retired ids stay reserved forever
  if (!dryRun) fs.writeFileSync(registryPath, JSON.stringify(reg, null, 1) + "\n");
  return { reg, fresh };
}
export { MICRO, TYPES as COMPONENT_TYPES };
