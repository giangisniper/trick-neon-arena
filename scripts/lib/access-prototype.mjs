/**
 * Spectator access prototype for ONE aisle bay (default 45°), applied to the web GLB variant only.
 * See docs/proposals/access-45deg/PROPOSAL.md and IMPLEMENTATION.md.
 *
 * Coordinates are aisle-local: u = radial distance along the aisle, t = sideways, y = height.
 *   world x = u*cosA + t*(-sinA),  world z = u*sinA + t*cosA
 *
 * Operations (all on the web copy; the source GLB is never touched):
 *   1. T4 back wall: remove the central 1.10 m aisle panel -> door; add lintel + sill.
 *   2. Outer wall: split the 45° segment into 2 piers + sill block + lintel -> 1.6 x 2.3 m gate.
 *   3. Remove six glass panels (T2 13/12, T3 22/21, T4 22/21); slim open railings take their place.
 *   7. Central staircase system T1 -> T2 -> T3 -> T4 inside the aisle (cfg.centralStairs).
 *   4. New: LED door/gate frames, catwalk LED edges, exterior landing, rails, first stair flight, lower landing.
 */
import { readAccessor } from "./glb.mjs";

// ------------------------------------------------------------------ dimensions (metres)
const LEVEL = 10.12; // T4 aisle top = catwalk top = gate sill = landing
const DOOR = { half: 0.55, u0: 20.0, u1: 20.28, top: 12.42, wallTop: 12.82 };
const WALL = { in: 21.7, out: 22.5 };
const GATE = { half: 0.8, top: 12.42 };
const LANDING = { u1: 24.7, half: 1.1, thick: 0.15 };
const STAIR = { width: 1.1, steps: 14, riser: 0.18, tread: 0.28 };
const RAIL = { h: 1.1, post: 0.05 };
const EMB = 0.02; // embed depth where a new part is anchored in an existing one

// ------------------------------------------------------------------ small helpers
const frame = (angleDeg) => {
  const a = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(a), uz = Math.sin(a), tx = -uz, tz = ux;
  return {
    toWorld: (u, t, y) => [u * ux + t * tx, y, u * uz + t * tz],
    toLocal: (x, y, z) => [x * ux + z * uz, x * tx + z * tz, y],
  };
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Accumulates closed hexahedra per material and emits flat-shaded triangles. */
class Builder {
  constructor(F) { this.F = F; this.prims = new Map(); this.tag = null; }
  /** logical component tag "TYPE|key" applied to the next boxes (one tag = one component; see scripts/lib/components.mjs) */
  t(tag) { this.tag = tag; return this; }
  prim(mat) { if (!this.prims.has(mat)) this.prims.set(mat, { pos: [], nor: [], idx: [], tags: [] }); return this.prims.get(mat); }
  /** c[i][j][k] = local [u,t,y] corner; i: u lo/hi, j: t lo/hi, k: y lo/hi. */
  hexa(mat, c) {
    const P = this.prim(mat);
    P.tags.push(this.tag);
    const w = (i, j, k) => this.F.toWorld(...c[i][j][k]);
    const centre = [0, 0, 0];
    for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) { const p = w(i, j, k); for (let a = 0; a < 3; a++) centre[a] += p[a] / 8; }
    const faces = [
      [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
      [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]],
      [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    ];
    for (const f of faces) {
      let q = f.map(([i, j, k]) => w(i, j, k));
      let n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
      const fc = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
      if (dot(n, sub(fc, centre)) < 0) { q = [q[0], q[3], q[2], q[1]]; n = cross(sub(q[1], q[0]), sub(q[2], q[0])); }
      const len = Math.hypot(...n) || 1;
      const base = P.pos.length / 3;
      for (const p of q) { P.pos.push(...p); P.nor.push(n[0] / len, n[1] / len, n[2] / len); }
      P.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  box(mat, u0, u1, t0, t1, y0, y1) {
    const c = [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => [i ? u1 : u0, j ? t1 : t0, k ? y1 : y0])));
    this.hexa(mat, c);
  }
}

// ------------------------------------------------------------------ glTF plumbing
function appendBuffer(state, data, target) {
  const pad = (4 - (state.bin.length % 4)) % 4;
  state.bin = Buffer.concat([state.bin, Buffer.alloc(pad), data]);
  const off = state.bin.length - data.length;
  state.json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: data.length, ...(target ? { target } : {}) });
  return state.json.bufferViews.length - 1;
}
function materialIndex(json, name, def) {
  let i = json.materials.findIndex((m) => m.name === name);
  if (i < 0) { if (!def) throw new Error(`material ${name} not found`); json.materials.push({ name, ...def }); i = json.materials.length - 1; }
  return i;
}
function emitNode(state, name, builder) {
  const { json } = state;
  const primitives = [];
  const manifest = [];
  for (const [matName, P] of builder.prims) {
    if (!P.idx.length) continue;
    P.tags.forEach((tag, block) => manifest.push({ node: name, prim: primitives.length, block, tag }));
    const pos = Float32Array.from(P.pos), nor = Float32Array.from(P.nor);
    if (P.pos.length / 3 > 65535) throw new Error(`${name}: too many vertices for 16-bit indices`);
    const idx = Uint16Array.from(P.idx);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], pos[i + a]); mx[a] = Math.max(mx[a], pos[i + a]); }
    const bvP = appendBuffer(state, Buffer.from(pos.buffer), 34962);
    const bvN = appendBuffer(state, Buffer.from(nor.buffer), 34962);
    const bvI = appendBuffer(state, Buffer.from(idx.buffer), 34963);
    json.accessors.push({ bufferView: bvP, componentType: 5126, count: pos.length / 3, type: "VEC3", min: mn, max: mx });
    const aP = json.accessors.length - 1;
    json.accessors.push({ bufferView: bvN, componentType: 5126, count: nor.length / 3, type: "VEC3" });
    const aN = json.accessors.length - 1;
    json.accessors.push({ bufferView: bvI, componentType: 5123, count: idx.length, type: "SCALAR" });
    const aI = json.accessors.length - 1;
    primitives.push({ attributes: { POSITION: aP, NORMAL: aN }, indices: aI, material: materialIndex(json, matName), mode: 4 });
  }
  json.meshes.push({ name, primitives });
  json.nodes.push({ name, mesh: json.meshes.length - 1 });
  json.scenes[0].nodes.push(json.nodes.length - 1);
  (state.manifest ??= []).push(...manifest);
}

/** Reads a mesh's triangle blocks (12 triangles = 36 indices = one box) with their local bounding boxes. */
function readBlocks(state, nodeName, F) {
  const { json } = state;
  const node = json.nodes.find((n) => n.name === nodeName);
  if (!node) throw new Error(`node ${nodeName} not found`);
  const prim = json.meshes[node.mesh].primitives[0];
  const g = { json, bin: state.bin };
  const pos = readAccessor(g, prim.attributes.POSITION);
  const idx = readAccessor(g, prim.indices);
  if (idx.length % 36) throw new Error(`${nodeName}: index count ${idx.length} is not a multiple of 36 (box blocks expected)`);
  const blocks = [];
  for (let b = 0; b < idx.length / 36; b++) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    const pts = [];
    for (let i = b * 36; i < b * 36 + 36; i++) {
      const l = F.toLocal(pos[3 * idx[i]], pos[3 * idx[i] + 1], pos[3 * idx[i] + 2]);
      pts.push(l);
      for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], l[a]); mx[a] = Math.max(mx[a], l[a]); }
    }
    blocks.push({ mn, mx, pts });
  }
  return { node, prim, idxAcc: json.accessors[prim.indices], idx, blocks };
}
/** Removes whole 36-index blocks from a mesh's index buffer, in place (compacting). */
function removeBlocks(state, info, remove) {
  const keep = [];
  for (let b = 0; b < info.blocks.length; b++) if (!remove.has(b)) for (let i = 0; i < 36; i++) keep.push(info.idx[b * 36 + i]);
  const acc = info.idxAcc, bv = state.json.bufferViews[acc.bufferView];
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const size = acc.componentType === 5125 ? 4 : 2;
  keep.forEach((v, i) => (size === 4 ? state.bin.writeUInt32LE(v, base + i * 4) : state.bin.writeUInt16LE(v, base + i * 2)));
  acc.count = keep.length;
  delete acc.min; delete acc.max;
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function expect(cond, msg) { if (!cond) throw new Error(`access prototype: ${msg}`); }

// ------------------------------------------------------------------ main entry
export function applyAccessPrototype(json, bin, cfg, report) {
  const state = { json, bin };
  // one entry per sector module: { id, angleDeg, tag, wings, frontGlass: "rebuild" | "keep" }
  const modules = cfg.modules ?? [{ id: "cornerA-45", angleDeg: cfg.angleDeg, tag: String(cfg.angleDeg), wings: true, frontGlass: "rebuild" }];
  for (const mod of modules) applyModule(state, cfg, mod, report);
  report.componentManifest = state.manifest ?? [];
  return state.bin;
}

/** Builds the access/staircase module of ONE sector. All dimensions are in the sector's local frame (u radial, t tangential, y up). */
function applyModule(state, cfg, mod, report) {
  const { json } = state;
  const F = frame(mod.angleDeg), tag = mod.tag;
  const log = (s) => (report.access ??= []).push(`[${mod.id}] ${s}`);

  const frameMat3 = "Metal_Dark";
  const metalDark = "Metal_Dark", metalPanel = "Metal_Panel", rail = "Rail_Steel", led = "Neon_Cyan", tread = "Stair_Tread_Violet";
  materialIndex(json, tread, { pbrMetallicRoughness: { baseColorFactor: [0.16, 0.09, 0.32, 1], metallicFactor: 0.3, roughnessFactor: 0.55 }, doubleSided: true });

  // ---- 1. T4 back wall: central aisle panel -> door
  {
    const info = readBlocks(state, "T4_ParetiFondo", F);
    const hit = info.blocks.map((b, i) => [b, i]).filter(([b]) => near(b.mn[1], -DOOR.half, 0.02) && near(b.mx[1], DOOR.half, 0.02) && near(b.mn[0], DOOR.u0, 0.02) && near(b.mx[0], DOOR.u1, 0.02));
    expect(hit.length === 1, `expected exactly 1 central aisle panel in T4_ParetiFondo, found ${hit.length}`);
    removeBlocks(state, info, new Set([hit[0][1]]));
    log(`T4_ParetiFondo: removed central aisle panel (t ±${DOOR.half}, u ${DOOR.u0}-${DOOR.u1}) -> 1.10 m door`);
    const b = new Builder(F);
    b.t("PO|door").box(metalDark, DOOR.u0, DOOR.u1, -DOOR.half, DOOR.half, DOOR.top, DOOR.wallTop); // lintel
    b.t("PO|door").box(metalDark, DOOR.u0, DOOR.u1, -DOOR.half, DOOR.half, LEVEL - 0.12, LEVEL); // sill
    const e = 0.012, w = 0.03; // LED frame on the aisle-facing side
    b.t("NE|door:frame").box(led, DOOR.u0 - e, DOOR.u0 + 0.002, -DOOR.half - w, -DOOR.half, LEVEL, DOOR.top);
    b.box(led, DOOR.u0 - e, DOOR.u0 + 0.002, DOOR.half, DOOR.half + w, LEVEL, DOOR.top);
    b.box(led, DOOR.u0 - e, DOOR.u0 + 0.002, -DOOR.half - w, DOOR.half + w, DOOR.top, DOOR.top + w);
    emitNode(state, `AccessDoor_T4_${tag}`, b);
  }

  // ---- 2. outer wall: 45° segment -> piers + sill + lintel (gate)
  {
    const info = readBlocks(state, "Parete_Esterna", F);
    const hit = info.blocks.map((b, i) => [b, i]).filter(([b]) => near((b.mn[1] + b.mx[1]) / 2, 0, 0.05) && near(b.mn[0], WALL.in, 0.02) && near(b.mx[0], WALL.out, 0.02));
    expect(hit.length === 1, `expected exactly 1 outer-wall segment at the aisle, found ${hit.length}`);
    const seg = hit[0][0];
    const tIn = Math.max(...seg.pts.filter((p) => near(p[0], WALL.in, 0.005)).map((p) => p[1]));
    const tOut = Math.max(...seg.pts.filter((p) => near(p[0], WALL.out, 0.005)).map((p) => p[1]));
    expect(tIn > 8 && tOut > tIn, `unexpected wall segment extents ${tIn}/${tOut}`);
    const [yLo, yHi] = [seg.mn[2], seg.mx[2]];
    removeBlocks(state, info, new Set([hit[0][1]]));
    log(`Parete_Esterna: split the 45° segment (t ±${tIn.toFixed(2)} inner / ±${tOut.toFixed(2)} outer) into 2 piers + sill + lintel -> gate ${(2 * GATE.half).toFixed(1)} x ${(GATE.top - LEVEL).toFixed(2)} m`);
    const b = new Builder(F);
    const pier = (sign) => {
      const c = [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => {
        const u = i ? WALL.out : WALL.in, tEdge = i ? tOut : tIn;
        const t = j === 0 ? (sign < 0 ? -tEdge : GATE.half) : (sign < 0 ? -GATE.half : tEdge);
        return [u, t, k ? yHi : yLo];
      })));
      b.t(sign < 0 ? "MV|gate:pierL" : "MV|gate:pierR").hexa(metalPanel, c);
    };
    pier(-1); pier(1);
    b.t("MV|gate:sill").box(metalPanel, WALL.in, WALL.out, -GATE.half, GATE.half, yLo, LEVEL); // sill block under the opening
    b.t("MV|gate:lintel").box(metalPanel, WALL.in, WALL.out, -GATE.half, GATE.half, GATE.top, yHi); // lintel
    emitNode(state, `AccessGate_${tag}`, b);
    // LED frame on both faces of the gate
    const l = new Builder(F).t("NE|gate:frame");
    const w = 0.03, d = 0.012;
    for (const [ua, ub] of [[WALL.out - 0.002, WALL.out + d], [WALL.in - d, WALL.in + 0.002]]) {
      l.box(led, ua, ub, -GATE.half - w, -GATE.half, LEVEL, GATE.top + w);
      l.box(led, ua, ub, GATE.half, GATE.half + w, LEVEL, GATE.top + w);
      l.box(led, ua, ub, -GATE.half, GATE.half, GATE.top, GATE.top + w);
    }
    emitNode(state, `AccessGate_${tag}_LED`, l);
  }

  // ---- 3. six glass panels: re-made as framed glass (dark posts, glass embedded in the existing top rail) joined to the staircase rails
  {
    const gl3 = new Builder(F), fr3 = new Builder(F);
    const GT3 = 0.014;
    const sq = 0.04;
    /** one framed-glass run between two tangential positions on the front line u = uc (dark posts at both ends, glass embedded into the top rail) */
    const frontBay = (uc, y0, y1, t0, t1, topRail, tg) => {
      const n = Math.max(1, Math.ceil(Math.abs(t1 - t0) / 1.3));
      for (let i = 0; i <= n; i++) {
        const t = t0 + ((t1 - t0) * i) / n, dir = Math.sign(t1 - t0), tc = i === 0 ? t0 + dir * sq / 2 : i === n ? t1 - dir * sq / 2 : t;
        fr3.t(`RG|${tg}`).box(frameMat3, uc - sq / 2, uc + sq / 2, tc - sq / 2, tc + sq / 2, y0 - 0.02, y1 + 0.02);
        if (i < n) {
          const ta = (i === 0 ? t0 + dir * sq : t + dir * sq / 2) - dir * 0.015, tb = ((i + 1 === n) ? t1 - dir * sq : t + (t1 - t0) / n - dir * sq / 2) + dir * 0.015;
          gl3.t(`VT|${tg}:${i + 1}`).box("Glass_Shield", uc - GT3 / 2, uc + GT3 / 2, Math.min(ta, tb), Math.max(ta, tb), y0 - 0.015, y1 - 0.01);
        }
      }
      if (topRail) fr3.t(`CR|${tg}`).box("Rail_Steel", uc - 0.03, uc + 0.03, Math.min(t0, t1), Math.max(t0, t1), y1 - 0.04, y1 + 0.02);
      return n;
    };
    for (const ring of ["Vetro_T2", "Vetro_T3", "Vetro_T4"]) {
      const info = readBlocks(state, ring, F);
      if (mod.frontGlass === "rebuild") { // corner A (45°): the six panels beside the aisle are re-made as framed glass
        const panels = (cfg.guards.find(([r]) => r === ring) ?? [ring, []])[1];
        for (const p of panels) {
          const blk = info.blocks[p];
          expect(blk, `${ring} panel ${p} missing`);
          expect(blk.mx[2] - blk.mn[2] > 0.9 && blk.mx[0] - blk.mn[0] < 0.1, `${ring} panel ${p} is not a thin vertical panel`);
          expect(Math.abs((blk.mn[1] + blk.mx[1]) / 2) < 6, `${ring} panel ${p} is not in the bay`);
          const uc = (blk.mn[0] + blk.mx[0]) / 2;
          let [t0, t1] = [blk.mn[1], blk.mx[1]];
          if (ring !== "Vetro_T2") { if (t0 > 0) t0 = 0.4375; else t1 = -0.4375; } // T3/T4: corner post shared with the stair rail
          const n = frontBay(uc, blk.mn[2], blk.mx[2], t0, t1, false, `front:${ring.replace("Vetro_", "")}:${t0 + t1 > 0 ? "R" : "L"}`);
          log(`${ring}: panel ${p} (t ${t0.toFixed(2)}..${t1.toFixed(2)}) removed -> framed glass (${n} bays, existing top rail kept)`);
        }
        removeBlocks(state, info, new Set(panels));
      } else { // side A (0°): original panels stay; only the 0.15-0.2 m strip between the stair rail and the first panel is closed
        for (const blk of info.blocks) {
          if (!(blk.mx[2] - blk.mn[2] > 0.9 && blk.mx[0] - blk.mn[0] < 0.1 && blk.mn[0] > 5)) continue; // thin vertical panels of THIS sector (u > 0)
          const lo = Math.min(Math.abs(blk.mn[1]), Math.abs(blk.mx[1])), sameSide = blk.mn[1] * blk.mx[1] > 0;
          if (!sameSide || lo < 0.5 || lo > 0.8 || Math.abs(blk.mn[1] + blk.mx[1]) > 12) continue;
          const sgn = blk.mn[1] > 0 ? 1 : -1, uc = (blk.mn[0] + blk.mx[0]) / 2;
          frontBay(uc, blk.mn[2], blk.mx[2], sgn * 0.4375, sgn * (lo + 0.02), true, `filler:${ring.replace("Vetro_", "")}:${sgn > 0 ? "R" : "L"}`);
          log(`${ring}: original panel (t ${blk.mn[1].toFixed(2)}..${blk.mx[1].toFixed(2)}) kept; filler bay ${(lo - 0.4375).toFixed(2)} m closes the strip to the stair rail`);
        }
      }
    }
    emitNode(state, `AccessRail_Front_${tag}`, fr3);
    emitNode(state, `AccessRail_Front_${tag}_Glass`, gl3);
  }

  // ---- 4. catwalk LED edges (the bay gallery = perimeter spectator walkway)
  {
    const b = new Builder(F);
    b.t("NE|catwalk:inner").box(led, 20.3, 20.33, -7.6, 7.6, LEVEL, LEVEL + 0.014);
    b.t("NE|catwalk:outer").box(led, 21.65, 21.68, -7.6, 7.6, LEVEL, LEVEL + 0.014);
    emitNode(state, `SpectatorCorridor_${tag}_LED`, b);
  }

  // ---- 5. exterior landing + rails
  const uW = WALL.out - EMB; // anchored 2 cm into the wall
  {
    const b = new Builder(F), l = new Builder(F);
    b.t("PL|extlanding").box(metalDark, uW, LANDING.u1, -LANDING.half, LANDING.half, LEVEL - LANDING.thick, LEVEL);
    l.t("NE|extlanding").box(led, LANDING.u1 - 0.002, LANDING.u1 + 0.012, -LANDING.half, LANDING.half, LEVEL - 0.1, LEVEL - 0.05);
    const post = (u, t, g) => b.t(`RG|extlanding:${g}`).box(rail, u - RAIL.post / 2, u + RAIL.post / 2, t - RAIL.post / 2, t + RAIL.post / 2, LEVEL, LEVEL + RAIL.h);
    const bar = (u0, u1, t0, t1, y, g) => b.t(`CR|extlanding:${g}`).box(rail, u0, u1, t0, t1, y, y + RAIL.post);
    const h = RAIL.post / 2, sx = STAIR.width + uW; // stair side meets the landing at u = sx
    // -t side
    for (let u = uW + h; u <= LANDING.u1 - h + 1e-6; u += (LANDING.u1 - uW - RAIL.post) / 4) post(u, -LANDING.half + h, "L");
    bar(uW, LANDING.u1, -LANDING.half, -LANDING.half + RAIL.post, LEVEL + RAIL.h - RAIL.post, "L"); bar(uW, LANDING.u1, -LANDING.half, -LANDING.half + RAIL.post, LEVEL + 0.5, "L");
    // outer side
    for (let t = -LANDING.half + h; t <= LANDING.half - h + 1e-6; t += (2 * LANDING.half - RAIL.post) / 4) post(LANDING.u1 - h, t, "O");
    bar(LANDING.u1 - RAIL.post, LANDING.u1, -LANDING.half, LANDING.half, LEVEL + RAIL.h - RAIL.post, "O"); bar(LANDING.u1 - RAIL.post, LANDING.u1, -LANDING.half, LANDING.half, LEVEL + 0.5, "O");
    // +t side, only beyond the stair opening
    for (let u = sx + h; u <= LANDING.u1 - h + 1e-6; u += (LANDING.u1 - sx - RAIL.post) / 2) post(u, LANDING.half - h, "R");
    bar(sx, LANDING.u1, LANDING.half - RAIL.post, LANDING.half, LEVEL + RAIL.h - RAIL.post, "R"); bar(sx, LANDING.u1, LANDING.half - RAIL.post, LANDING.half, LEVEL + 0.5, "R");
    emitNode(state, `AccessLanding_T4_${tag}`, b);
    emitNode(state, `AccessLanding_T4_${tag}_LED`, l);
  }

  // ---- 6. first stair flight along the facade (descends towards +t) + lower landing
  {
    const b = new Builder(F), l = new Builder(F), s = new Builder(F);
    const t0 = LANDING.half, uS1 = uW + STAIR.width + EMB; // flight spans u [uW, uW + width]
    const uA = uW, uB = uW + STAIR.width;
    for (let i = 0; i < STAIR.steps; i++) {
      const ta = t0 + STAIR.tread * i, tb = ta + STAIR.tread;
      const top = LEVEL - STAIR.riser * (i + 1);
      s.t(`SC|ext:${String(i + 1).padStart(2, "0")}`).box(tread, uA, uB, ta, tb, top - STAIR.riser, top); // solid step block (open underneath the flight, see fascia)
      l.t("NE|ext:nosing").box(led, uA + 0.04, uB - 0.04, tb - 0.04, tb, top, top + 0.012); // nosing LED
    }
    const tEnd = t0 + STAIR.tread * STAIR.steps, yEnd = LEVEL - STAIR.riser * STAIR.steps;
    // outer fascia (sloped plate hanging under the flight on the open side)
    const th = 0.3;
    b.t("TR|ext:fascia").hexa(metalDark, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => {
      const u = i ? uB + 0.05 : uB;
      const t = j ? tEnd : t0;
      const yTop = j ? yEnd : LEVEL; // slope line through the step noses
      return [u, t, k ? yTop : yTop - th - STAIR.riser];
    }))));
    // lower landing
    b.t("PL|ext:lower").box(metalDark, uA, uB, tEnd, tEnd + 1.2, yEnd - LANDING.thick, yEnd);
    l.t("NE|ext:lower").box(led, uA + 0.04, uB - 0.04, tEnd + 1.2 - 0.002, tEnd + 1.2 + 0.012, yEnd - 0.1, yEnd - 0.05);
    // handrail along the open (outer) side of the flight and the lower landing
    const rb = new Builder(F);
    const h = RAIL.post / 2, uR = uB + 0.05 - h;
    const slope = (t) => LEVEL - ((t - t0) * STAIR.riser) / STAIR.tread;
    const nPost = 6;
    for (let i = 0; i <= nPost; i++) { const t = t0 + ((tEnd - t0) * i) / nPost; rb.t("RG|ext:flight").box(rail, uR - h, uR + h, t - h, t + h, slope(t) - STAIR.riser, slope(t) - STAIR.riser + RAIL.h); }
    const tilted = (yOff) => rb.t("CR|ext:flight").hexa(rail, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => [i ? uR + h : uR - h, j ? tEnd : t0, (j ? slope(tEnd) : slope(t0)) - STAIR.riser + yOff + (k ? RAIL.post : 0)]))));
    tilted(RAIL.h - RAIL.post); tilted(0.5);
    rb.t("CR|ext:lower").box(rail, uR - h, uR + h, tEnd, tEnd + 1.2, yEnd + RAIL.h - RAIL.post, yEnd + RAIL.h); rb.t("CR|ext:lower").box(rail, uR - h, uR + h, tEnd, tEnd + 1.2, yEnd + 0.5, yEnd + 0.5 + RAIL.post);
    rb.t("RG|ext:lower").box(rail, uR - h, uR + h, tEnd + 1.2 - h, tEnd + 1.2 + h, yEnd, yEnd + RAIL.h);
    rb.t("CR|ext:lower").box(rail, uA, uB + 0.05, tEnd + 1.2 - RAIL.post, tEnd + 1.2, yEnd + RAIL.h - RAIL.post, yEnd + RAIL.h);
    rb.t("CR|ext:lower").box(rail, uA, uB + 0.05, tEnd + 1.2 - RAIL.post, tEnd + 1.2, yEnd + 0.5, yEnd + 0.5 + RAIL.post);
    emitNode(state, `AccessStair_T4_${tag}_Steps`, s);
    emitNode(state, `AccessStair_T4_${tag}_Frame`, b);
    emitNode(state, `AccessStair_T4_${tag}_Rail`, rb);
    emitNode(state, `AccessStair_T4_${tag}_LED`, l);
    void uS1;
    log(`exterior stair: ${STAIR.steps} steps (riser ${STAIR.riser}, tread ${STAIR.tread}, width ${STAIR.width}) from y ${LEVEL} to ${yEnd.toFixed(2)} along the facade, lower landing 1.1 x 1.2`);
  }

  // ---- 7. central staircase system T1 -> T2 -> T3 -> T4 (refined: every flight starts and ends on a real surface)
  if (cfg.centralStairs) {
    const removeWhere = (nodeName, pred, count) => {
      const info = readBlocks(state, nodeName, F);
      const hit = new Set(info.blocks.map((b, i) => [b, i]).filter(([b]) => pred(b)).map(([, i]) => i));
      expect(hit.size === count, `${nodeName}: expected ${count} aisle blocks, found ${hit.size}`);
      removeBlocks(state, info, hit);
      log(`${nodeName}: removed ${count} central aisle block(s) (u ${[...hit].map((i) => `${info.blocks[i].mn[0].toFixed(2)}-${info.blocks[i].mx[0].toFixed(2)} y ${info.blocks[i].mn[2].toFixed(2)}-${info.blocks[i].mx[2].toFixed(2)}`).join("; ")})`);
    };
    const central = (b, uLo, uHi, w) => b.mn[1] > -w && b.mx[1] < w && b.mn[0] >= uLo - 0.02 && b.mx[0] <= uHi + 0.02;
    // kept on purpose: T1_Scale b8 (T1 aisle floor y 0.42 = the entrance landing), T2_Scale (T2 aisle floor y 2.7 = landing 2), T3_Scale b11 (T3 landing y 6.72)
    removeWhere("T1_Scale", (b) => central(b, 9.2, 10.3, 0.7), 1);
    removeWhere("T1T2_Raccordo", (b) => central(b, 10.1, 11.4, 0.55), 1);
    removeWhere("T3_Scale", (b) => central(b, 14.6, 15.7, 0.6) && b.mx[0] < 15.7, 1);
    removeWhere("T4_Scale", (b) => central(b, 18.0, 20.1, 0.6), 2);
    removeWhere("T3_Sbalzo", (b) => central(b, 13.1, 14.8, 0.55), 1);
    removeWhere("T4_Sbalzo", (b) => central(b, 16.5, 18.2, 0.55), 1);
    removeWhere("T3_ParetiFondo", (b) => central(b, 16.5, 16.95, 0.6), 1);
    // light decals that sat on the removed blocks (the ones on kept blocks stay)
    removeWhere("T1_Neon_Scale_cyan", (b) => central(b, 9.2, 9.3, 0.5), 1);
    removeWhere("T2_Neon_Fronte_pink", (b) => central(b, 11.2, 11.35, 0.5), 1);
    removeWhere("T2_Neon_Scale_cyan", (b) => central(b, 11.2, 11.35, 0.5), 1);
    removeWhere("T3_Neon_Fronte_cyan", (b) => central(b, 13.1, 13.25, 0.5), 1);
    removeWhere("T3_Neon_Scale_cyan", (b) => central(b, 14.6, 15.7, 0.5), 2);
    removeWhere("T4_Neon_Fronte_cyan", (b) => central(b, 16.5, 16.65, 0.5), 1);
    removeWhere("T4_Neon_Scale_cyan", (b) => central(b, 18.0, 19.1, 0.5), 2);

    // local, slightly dimmer copy of the cyan neon for the staircase only (arena neon untouched)
    const ledMat = "Neon_Cyan_Stair";
    const cy = json.materials.find((m) => m.name === "Neon_Cyan");
    const ledDef = JSON.parse(JSON.stringify(cy)); delete ledDef.name;
    ledDef.extensions.KHR_materials_emissive_strength.emissiveStrength = cfg.stairLedStrength ?? 1.1;
    materialIndex(json, ledMat, ledDef);
    const glassMat = "Glass_Shield", frameMat = "Metal_Dark", handMat = "Rail_Steel";

    const H = 0.42, R0 = 0.42, R1 = 0.455, RT = 0.035, GT = 0.014, DEP = 0.16, HR = 0.95; // tread half-width, rail t range, rail size, glass thickness, stringer depth, handrail height
    const st = new Builder(F), fr = new Builder(F), rl = new Builder(F), gl = new Builder(F), ld = new Builder(F);
    const flights = {
      A: { id: "T1-T2", u0: 8.8, y0: 0.42, n: 12, riser: 0.19, tread: (11.3 - 8.8) / 12 },
      B: { id: "T2-T3", u0: 11.65, y0: 2.7, n: 21, riser: (6.72 - 2.7) / 21, tread: (15.65 - 11.65) / 21 },
      C: { id: "T3-T4", u0: 16.42, y0: 6.72, n: 18, riser: (10.12 - 6.72) / 18, tread: 0.19 },
    };
    for (const f of Object.values(flights)) { f.slope = f.riser / f.tread; f.uEnd = f.u0 + f.n * f.tread; f.line = (u) => f.y0 + f.riser + (u - f.u0) * f.slope; f.trail = (u) => f.y0 + (u - f.u0) * f.slope; }
    const stepTop = (f, k) => f.y0 + f.riser * k;
    // what each flight stands on, as [uUntil, baseY, halfWidth] segments (every step is a solid block down to the structure below, so no gap shows under or beside it)
    const supports = {
      A: [[9.25, 0.42, H], [Infinity, 0, H]], // T1 aisle block, then the floor (the old raccordo core is gone)
      B: [[12.25, 2.7, H], [13.2, 3.12, H], [14.15, 3.54, H], [14.43, 5.04, H], [14.7, 4.7, H], [Infinity, 4.7, 0.5]], // T2 aisle blocks, T2 wall, slab underside, then the former T3 trench
      C: [[16.6, 6.72, H], [18.1, 6.72, H], [Infinity, 8.1, 0.5]], // T3 landing, then a solid wedge from the T3 deck level, then the T4 trench floor
    };
    const FK = { A: "F1", B: "F2", C: "F3" }; // flight keys: F1 T1-T2, F2 T2-T3, F3 T3-T4
    for (const [key, f] of Object.entries(flights)) {
      for (let k = 1; k <= f.n; k++) {
        const ua = f.u0 + (k - 1) * f.tread, ub = ua + f.tread, top = stepTop(f, k);
        let u = ua, topHalf = H;
        for (const [uUntil, base, half] of supports[key]) {
          if (u >= ub - 1e-9) break;
          const seg = Math.min(uUntil, ub);
          if (seg > u + 1e-9) { const sk = `SC|${FK[key]}:${String(k).padStart(2, "0")}`; if (top - 0.04 > base + 1e-6) fr.t(sk).box(frameMat, u, seg, -half, half, base, top - 0.04); st.t(sk).box(tread, u, seg, -half, half, top - 0.04, top); u = seg; topHalf = half; }
        }
        void topHalf;
        ld.t(`NE|${FK[key]}:nosing`).box(ledMat, ua, ua + 0.03, -H + 0.05, H - 0.05, top, top + 0.01); // illuminated nosing (local, dimmer material)
      }
      // sloped side stringers: they carry the glass and close the sides of the flight
      const uStart = f.u0 + DEP / f.slope, uStop = key === "B" ? 14.7 : key === "C" ? 18.1 : f.uEnd;
      for (const sgn of [-1, 1]) {
        const t0 = sgn < 0 ? -R1 : R0, t1 = sgn < 0 ? -R0 : R1;
        fr.t(`TR|${FK[key]}:${sgn < 0 ? "L" : "R"}`).hexa(frameMat, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => { const u = i ? uStop : uStart; return [u, j ? t1 : t0, f.trail(u) - (k ? 0 : DEP)]; }))));
      }
      log(`stair ${f.id}: ${f.n} steps, riser ${f.riser.toFixed(3)}, tread ${f.tread.toFixed(3)} (${((Math.atan(f.slope) * 180) / Math.PI).toFixed(1)}°), u ${f.u0.toFixed(2)}-${f.uEnd.toFixed(2)}, y ${f.y0.toFixed(2)}-${(f.y0 + f.n * f.riser).toFixed(2)}`);
    }
    fr.t("PL|T4slab").box(frameMat, 19.84, 20.0, -0.5, 0.5, 8.1, 10.08); st.t("PL|T4slab").box(tread, 19.84, 20.0, -0.5, 0.5, 10.08, 10.12); // T4 floor slab up to the existing door
    // T2 landing wings: floor from the landing to both tribune decks, solid down to the ground (no void under the landing)
    if (mod.wings) for (const sgn of [-1, 1]) {
      const a2 = sgn < 0 ? -1.04 : 0.54, b2 = sgn < 0 ? -0.54 : 1.04;
      fr.t(`PV|wing:${sgn < 0 ? "L" : "R"}`).box(frameMat, 11.3, 12.07, a2, b2, 0, 2.66); st.t(`PV|wing:${sgn < 0 ? "L" : "R"}`).box(tread, 11.3, 12.07, a2, b2, 2.66, 2.7);
    }

    // ---- rails: ONE railing per side = dark posts + steel handrail with a cyan strip on top + glass infill from the stringer up to the handrail
    const railRun = (f, uList) => {
      const pts = uList.map((u) => ({ u, top: f.line(u) + HR, base: f.trail(u) - 0.03 }));
      for (const sgn of [-1, 1]) {
        const t0 = sgn < 0 ? -R1 : R0, t1 = sgn < 0 ? -R0 : R1, tc = (t0 + t1) / 2;
        const lerpY = (a, b, u) => a.top + (b.top - a.top) * ((u - a.u) / (b.u - a.u));
        const sd = sgn < 0 ? "L" : "R", fk = FK[Object.keys(flights).find((q) => flights[q] === f)];
        for (const p of pts) rl.t(`RG|${fk}:${sd}`).box(frameMat, p.u - RT / 2, p.u + RT / 2, t0, t1, p.base, p.top);
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const slab = (B, mat, ya, yb, tlo, thi, pad) => B.hexa(mat, [0, 1].map((ii) => [0, 1].map((j) => [0, 1].map((k) => { const u = ii ? b.u + pad : a.u - pad; return [u, j ? thi : tlo, lerpY(a, b, u) - (k ? ya : yb)]; }))));
          slab(rl.t(`CR|${fk}:${sd}`), handMat, 0, RT, t0, t1, RT / 2); // handrail
          slab(ld.t(`NE|${fk}:handrail:${sd}`), ledMat, -0.01, 0, tc - 0.01, tc + 0.01, RT / 2); // cyan strip along the top of the handrail (visible from both sides)
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], uA = a.u + RT / 2 - 0.015, uB = b.u - RT / 2 + 0.015;
          gl.t(`VT|${fk}:${sd}:${i + 1}`).hexa(glassMat, [0, 1].map((ii) => [0, 1].map((j) => [0, 1].map((k) => { const u = ii ? uB : uA; return [u, tc + (j ? GT / 2 : -GT / 2), k ? lerpY(a, b, u) - RT + 0.015 : f.trail(u) - 0.015]; }))));
        }
      }
    };
    const evenly = (f, kFrom, kTo, step = 0.8) => { const uA = f.u0 + (kFrom - 1) * f.tread + 0.03, uB = f.u0 + kTo * f.tread - 0.03, n = Math.max(1, Math.ceil((uB - uA) / step)); return Array.from({ length: n + 1 }, (_, i) => uA + ((uB - uA) * i) / n); };
    railRun(flights.A, evenly(flights.A, 5, 12)); // steps 1-4 stay open to the T1 decks; the T2 landing is open on both sides
    railRun(flights.B, evenly(flights.B, 3, 19)); // first two and last two steps open: people step on/off at the landings
    railRun(flights.C, [16.83, 17.43, 18.03]); // under the T4 slab; inside the T4 trench the side walls and the deck guards protect
    // deck-level guards along the T4 trench (the stair runs below the deck there): glass from the deck up to the handrail
    let gRun = 0;
    const flatRun = (u0, u1, base, top, tcentre) => {
      const gk = `G${++gRun}`;
      const n = Math.max(1, Math.ceil((u1 - u0) / 0.75));
      const pts = Array.from({ length: n + 1 }, (_, i) => u0 + ((u1 - u0) * i) / n);
      for (const sgn of [-1, 1]) {
        const t0 = sgn < 0 ? -tcentre - RT / 2 : tcentre - RT / 2, t1 = t0 + RT, tc = (t0 + t1) / 2;
        const sd = sgn < 0 ? "L" : "R";
        for (const u of pts) rl.t(`RG|${gk}:${sd}`).box(frameMat, u - RT / 2, u + RT / 2, t0, t1, base - 0.02, top);
        rl.t(`CR|${gk}:${sd}`).box(handMat, u0 - RT / 2, u1 + RT / 2, t0, t1, top - RT, top);
        ld.t(`NE|${gk}:${sd}`).box(ledMat, u0 - RT / 2, u1 + RT / 2, tc - 0.01, tc + 0.01, top, top + 0.01);
        for (let i = 0; i < pts.length - 1; i++) gl.t(`VT|${gk}:${sd}:${i + 1}`).box(glassMat, pts[i] + RT / 2 - 0.015, pts[i + 1] - RT / 2 + 0.015, tc - GT / 2, tc + GT / 2, base - 0.015, top - RT + 0.015);
      }
    };
    flatRun(18.12, 19.03, 9.7, 10.7, 0.5175);
    flatRun(19.07, 19.5, 10.12, 11.12, 0.5175);
    // ---- clean slab openings: dark coaming with a cyan strip along the cut edges (T3/T4 cantilever slabs)
    for (const sgn of [-1, 1]) {
      const edge = (u0, u1, ySlab, tIn) => {
        const a = sgn < 0 ? -tIn - 0.06 : tIn, b = a + 0.06, ck = `coaming:${ySlab < 8 ? "T3" : "T4"}:${sgn < 0 ? "L" : "R"}`;
        fr.t(`PA|${ck}`).box(frameMat, u0, u1, a, b, ySlab - 0.005, ySlab + 0.07);
        ld.t(`NE|${ck}`).box(ledMat, u0, u1, a + 0.02, a + 0.04, ySlab + 0.07, ySlab + 0.082);
      };
      edge(13.2, 14.7, 6.22, 0.45);
      edge(16.6, 18.1, 9.62, 0.46);
    }
    emitNode(state, `AccessStairs_${tag}_Steps`, st);
    emitNode(state, `AccessStairs_${tag}_Frame`, fr);
    emitNode(state, `AccessStairs_${tag}_Rail`, rl);
    emitNode(state, `AccessStairs_${tag}_Glass`, gl);
    emitNode(state, `AccessStairs_${tag}_LED`, ld);
  }

}
