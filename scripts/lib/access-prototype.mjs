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
  constructor(F) { this.F = F; this.prims = new Map(); }
  prim(mat) { if (!this.prims.has(mat)) this.prims.set(mat, { pos: [], nor: [], idx: [] }); return this.prims.get(mat); }
  /** c[i][j][k] = local [u,t,y] corner; i: u lo/hi, j: t lo/hi, k: y lo/hi. */
  hexa(mat, c) {
    const P = this.prim(mat);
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
  for (const [matName, P] of builder.prims) {
    if (!P.idx.length) continue;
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
  const F = frame(cfg.angleDeg);
  const state = { json, bin };
  const log = (s) => (report.access ??= []).push(s);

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
    b.box(metalDark, DOOR.u0, DOOR.u1, -DOOR.half, DOOR.half, DOOR.top, DOOR.wallTop); // lintel
    b.box(metalDark, DOOR.u0, DOOR.u1, -DOOR.half, DOOR.half, LEVEL - 0.12, LEVEL); // sill
    const e = 0.012, w = 0.03; // LED frame on the aisle-facing side
    b.box(led, DOOR.u0 - e, DOOR.u0 + 0.002, -DOOR.half - w, -DOOR.half, LEVEL, DOOR.top);
    b.box(led, DOOR.u0 - e, DOOR.u0 + 0.002, DOOR.half, DOOR.half + w, LEVEL, DOOR.top);
    b.box(led, DOOR.u0 - e, DOOR.u0 + 0.002, -DOOR.half - w, DOOR.half + w, DOOR.top, DOOR.top + w);
    emitNode(state, "AccessDoor_T4_45", b);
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
      b.hexa(metalPanel, c);
    };
    pier(-1); pier(1);
    b.box(metalPanel, WALL.in, WALL.out, -GATE.half, GATE.half, yLo, LEVEL); // sill block under the opening
    b.box(metalPanel, WALL.in, WALL.out, -GATE.half, GATE.half, GATE.top, yHi); // lintel
    emitNode(state, "AccessGate_45", b);
    // LED frame on both faces of the gate
    const l = new Builder(F);
    const w = 0.03, d = 0.012;
    for (const [ua, ub] of [[WALL.out - 0.002, WALL.out + d], [WALL.in - d, WALL.in + 0.002]]) {
      l.box(led, ua, ub, -GATE.half - w, -GATE.half, LEVEL, GATE.top + w);
      l.box(led, ua, ub, GATE.half, GATE.half + w, LEVEL, GATE.top + w);
      l.box(led, ua, ub, -GATE.half, GATE.half, GATE.top, GATE.top + w);
    }
    emitNode(state, "AccessGate_45_LED", l);
  }

  // ---- 3. six glass panels removed -> slim open railings (no opaque walls); the glass frame rails (Telaio) stay
  {
    const b = new Builder(F);
    const sq = 0.03;
    for (const [ring, panels] of cfg.guards) {
      const info = readBlocks(state, ring, F);
      for (const p of panels) {
        const blk = info.blocks[p];
        expect(blk, `${ring} panel ${p} missing`);
        expect(blk.mx[2] - blk.mn[2] > 0.9 && blk.mx[0] - blk.mn[0] < 0.1, `${ring} panel ${p} is not a thin vertical panel`);
        expect(Math.abs((blk.mn[1] + blk.mx[1]) / 2) < 6, `${ring} panel ${p} is not in the 45° bay`);
        const uc = (blk.mn[0] + blk.mx[0]) / 2, [t0, t1] = [blk.mn[1], blk.mx[1]], [y0, y1] = [blk.mn[2], blk.mx[2]];
        const n = Math.max(1, Math.ceil((t1 - t0) / 1.1));
        for (let i = 0; i <= n; i++) {
          const t = t0 + ((t1 - t0) * i) / n, tc = i === 0 ? t + sq / 2 : i === n ? t - sq / 2 : t;
          b.box(rail, uc - sq / 2, uc + sq / 2, tc - sq / 2, tc + sq / 2, y0 - EMB, y1 + EMB);
        }
        b.box(rail, uc - sq / 2, uc + sq / 2, t0, t1, y0 + (y1 - y0) * 0.5 - sq / 2, y0 + (y1 - y0) * 0.5 + sq / 2); // mid rail
        b.box(rail, uc - sq / 2, uc + sq / 2, t0, t1, y0 + 0.12 - sq / 2, y0 + 0.12 + sq / 2); // toe rail
        log(`${ring}: panel ${p} (t ${t0.toFixed(2)}..${t1.toFixed(2)}, y ${y0.toFixed(2)}..${y1.toFixed(2)}) removed -> slim rail (${n + 1} posts, mid + toe rail)`);
      }
      removeBlocks(state, info, new Set(panels));
    }
    emitNode(state, "AccessRail_Front_45", b);
  }

  // ---- 4. catwalk LED edges (the bay gallery = perimeter spectator walkway)
  {
    const b = new Builder(F);
    b.box(led, 20.3, 20.33, -7.6, 7.6, LEVEL, LEVEL + 0.014);
    b.box(led, 21.65, 21.68, -7.6, 7.6, LEVEL, LEVEL + 0.014);
    emitNode(state, "SpectatorCorridor_45_LED", b);
  }

  // ---- 5. exterior landing + rails
  const uW = WALL.out - EMB; // anchored 2 cm into the wall
  {
    const b = new Builder(F), l = new Builder(F);
    b.box(metalDark, uW, LANDING.u1, -LANDING.half, LANDING.half, LEVEL - LANDING.thick, LEVEL);
    l.box(led, LANDING.u1 - 0.002, LANDING.u1 + 0.012, -LANDING.half, LANDING.half, LEVEL - 0.1, LEVEL - 0.05);
    const post = (u, t) => b.box(rail, u - RAIL.post / 2, u + RAIL.post / 2, t - RAIL.post / 2, t + RAIL.post / 2, LEVEL, LEVEL + RAIL.h);
    const bar = (u0, u1, t0, t1, y) => b.box(rail, u0, u1, t0, t1, y, y + RAIL.post);
    const h = RAIL.post / 2, sx = STAIR.width + uW; // stair side meets the landing at u = sx
    // -t side
    for (let u = uW + h; u <= LANDING.u1 - h + 1e-6; u += (LANDING.u1 - uW - RAIL.post) / 4) post(u, -LANDING.half + h);
    bar(uW, LANDING.u1, -LANDING.half, -LANDING.half + RAIL.post, LEVEL + RAIL.h - RAIL.post); bar(uW, LANDING.u1, -LANDING.half, -LANDING.half + RAIL.post, LEVEL + 0.5);
    // outer side
    for (let t = -LANDING.half + h; t <= LANDING.half - h + 1e-6; t += (2 * LANDING.half - RAIL.post) / 4) post(LANDING.u1 - h, t);
    bar(LANDING.u1 - RAIL.post, LANDING.u1, -LANDING.half, LANDING.half, LEVEL + RAIL.h - RAIL.post); bar(LANDING.u1 - RAIL.post, LANDING.u1, -LANDING.half, LANDING.half, LEVEL + 0.5);
    // +t side, only beyond the stair opening
    for (let u = sx + h; u <= LANDING.u1 - h + 1e-6; u += (LANDING.u1 - sx - RAIL.post) / 2) post(u, LANDING.half - h);
    bar(sx, LANDING.u1, LANDING.half - RAIL.post, LANDING.half, LEVEL + RAIL.h - RAIL.post); bar(sx, LANDING.u1, LANDING.half - RAIL.post, LANDING.half, LEVEL + 0.5);
    emitNode(state, "AccessLanding_T4_45", b);
    emitNode(state, "AccessLanding_T4_45_LED", l);
  }

  // ---- 6. first stair flight along the facade (descends towards +t) + lower landing
  {
    const b = new Builder(F), l = new Builder(F), s = new Builder(F);
    const t0 = LANDING.half, uS1 = uW + STAIR.width + EMB; // flight spans u [uW, uW + width]
    const uA = uW, uB = uW + STAIR.width;
    for (let i = 0; i < STAIR.steps; i++) {
      const ta = t0 + STAIR.tread * i, tb = ta + STAIR.tread;
      const top = LEVEL - STAIR.riser * (i + 1);
      s.box(tread, uA, uB, ta, tb, top - STAIR.riser, top); // solid step block (open underneath the flight, see fascia)
      l.box(led, uA + 0.04, uB - 0.04, tb - 0.04, tb, top, top + 0.012); // nosing LED
    }
    const tEnd = t0 + STAIR.tread * STAIR.steps, yEnd = LEVEL - STAIR.riser * STAIR.steps;
    // outer fascia (sloped plate hanging under the flight on the open side)
    const th = 0.3;
    b.hexa(metalDark, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => {
      const u = i ? uB + 0.05 : uB;
      const t = j ? tEnd : t0;
      const yTop = j ? yEnd : LEVEL; // slope line through the step noses
      return [u, t, k ? yTop : yTop - th - STAIR.riser];
    }))));
    // lower landing
    b.box(metalDark, uA, uB, tEnd, tEnd + 1.2, yEnd - LANDING.thick, yEnd);
    l.box(led, uA + 0.04, uB - 0.04, tEnd + 1.2 - 0.002, tEnd + 1.2 + 0.012, yEnd - 0.1, yEnd - 0.05);
    // handrail along the open (outer) side of the flight and the lower landing
    const rb = new Builder(F);
    const h = RAIL.post / 2, uR = uB + 0.05 - h;
    const slope = (t) => LEVEL - ((t - t0) * STAIR.riser) / STAIR.tread;
    const nPost = 6;
    for (let i = 0; i <= nPost; i++) { const t = t0 + ((tEnd - t0) * i) / nPost; rb.box(rail, uR - h, uR + h, t - h, t + h, slope(t) - STAIR.riser, slope(t) - STAIR.riser + RAIL.h); }
    const tilted = (yOff) => rb.hexa(rail, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => [i ? uR + h : uR - h, j ? tEnd : t0, (j ? slope(tEnd) : slope(t0)) - STAIR.riser + yOff + (k ? RAIL.post : 0)]))));
    tilted(RAIL.h - RAIL.post); tilted(0.5);
    rb.box(rail, uR - h, uR + h, tEnd, tEnd + 1.2, yEnd + RAIL.h - RAIL.post, yEnd + RAIL.h); rb.box(rail, uR - h, uR + h, tEnd, tEnd + 1.2, yEnd + 0.5, yEnd + 0.5 + RAIL.post);
    rb.box(rail, uR - h, uR + h, tEnd + 1.2 - h, tEnd + 1.2 + h, yEnd, yEnd + RAIL.h);
    rb.box(rail, uA, uB + 0.05, tEnd + 1.2 - RAIL.post, tEnd + 1.2, yEnd + RAIL.h - RAIL.post, yEnd + RAIL.h);
    rb.box(rail, uA, uB + 0.05, tEnd + 1.2 - RAIL.post, tEnd + 1.2, yEnd + 0.5, yEnd + 0.5 + RAIL.post);
    emitNode(state, "AccessStair_T4_45_Steps", s);
    emitNode(state, "AccessStair_T4_45_Frame", b);
    emitNode(state, "AccessStair_T4_45_Rail", rb);
    emitNode(state, "AccessStair_T4_45_LED", l);
    void uS1;
    log(`exterior stair: ${STAIR.steps} steps (riser ${STAIR.riser}, tread ${STAIR.tread}, width ${STAIR.width}) from y ${LEVEL} to ${yEnd.toFixed(2)} along the facade, lower landing 1.1 x 1.2`);
  }

  // ---- 7. central staircase system T1 -> T2 -> T3 -> T4 (replaces the dead-end aisle blocks)
  if (cfg.centralStairs) {
    const removeWhere = (nodeName, pred, count) => {
      const info = readBlocks(state, nodeName, F);
      const hit = new Set(info.blocks.map((b, i) => [b, i]).filter(([b]) => pred(b)).map(([, i]) => i));
      expect(hit.size === count, `${nodeName}: expected ${count} aisle blocks, found ${hit.size}`);
      removeBlocks(state, info, hit);
      log(`${nodeName}: removed ${count} central aisle block(s) (u ${[...hit].map((i) => `${info.blocks[i].mn[0].toFixed(2)}-${info.blocks[i].mx[0].toFixed(2)} y ${info.blocks[i].mn[2].toFixed(2)}-${info.blocks[i].mx[2].toFixed(2)}`).join("; ")})`);
    };
    const central = (b, uLo, uHi, w) => b.mn[1] > -w && b.mx[1] < w && b.mn[0] >= uLo - 0.02 && b.mx[0] <= uHi + 0.02;
    removeWhere("T1_Scale", (b) => central(b, 8.2, 10.3, 0.7), 2);
    removeWhere("T1T2_Raccordo", (b) => central(b, 10.1, 11.4, 0.55), 1);
    removeWhere("T3_Scale", (b) => central(b, 14.6, 15.7, 0.6), 1);
    removeWhere("T4_Scale", (b) => central(b, 18.0, 20.1, 0.6), 2);
    removeWhere("T3_Sbalzo", (b) => central(b, 13.1, 14.8, 0.55), 1);
    removeWhere("T4_Sbalzo", (b) => central(b, 16.5, 18.2, 0.55), 1);
    removeWhere("T3_ParetiFondo", (b) => central(b, 16.5, 16.95, 0.6), 1);
    // light decals that sat on the removed aisle blocks
    removeWhere("T1_Neon_Fronte_pink", (b) => central(b, 8.2, 8.35, 0.5), 1);
    removeWhere("T1_Neon_Scale_cyan", (b) => central(b, 8.2, 9.3, 0.5), 2);
    removeWhere("T2_Neon_Fronte_pink", (b) => central(b, 11.2, 11.35, 0.5), 1);
    removeWhere("T2_Neon_Scale_cyan", (b) => central(b, 11.2, 11.35, 0.5), 1);
    removeWhere("T3_Neon_Fronte_cyan", (b) => central(b, 13.1, 13.25, 0.5), 1);
    removeWhere("T3_Neon_Scale_cyan", (b) => central(b, 14.6, 15.7, 0.5), 2);
    removeWhere("T4_Neon_Fronte_cyan", (b) => central(b, 16.5, 16.65, 0.5), 1);
    removeWhere("T4_Neon_Scale_cyan", (b) => central(b, 18.0, 19.1, 0.5), 2);

    const H = 0.42, RT = 0.035, DEP = 0.22, ROOF = 0.9;
    const st = new Builder(F), fr = new Builder(F), rl = new Builder(F), ld = new Builder(F);
    const flights = [
      { id: "T1-T2", u0: 7.95, y0: 0, n: 15, riser: 0.18, tread: 0.19, solid: true },
      { id: "T2-T3", u0: 11.3, y0: 2.7, n: 22, riser: (6.72 - 2.7) / 22, tread: (15.65 - 11.3) / 22 },
      { id: "T3-T4", u0: 16.42, y0: 6.72, n: 18, riser: (10.12 - 6.72) / 18, tread: 0.19 },
    ];
    for (const f of flights) {
      const slope = f.riser / f.tread, uEnd = f.u0 + f.n * f.tread;
      for (let k = 1; k <= f.n; k++) {
        const ua = f.u0 + (k - 1) * f.tread, ub = ua + f.tread, top = f.y0 + f.riser * k;
        if (f.solid) { fr.box("Metal_Dark", ua, ub, -H, H, f.y0, top - 0.04); st.box(tread, ua, ub, -H, H, top - 0.04, top); }
        else st.box(tread, ua, ub, -H, H, top - f.riser, top);
        ld.box(led, ua, ua + 0.035, -H + 0.04, H - 0.04, top, top + 0.012); // illuminated nosing
      }
      for (const sgn of [-1, 1]) {
        const t0 = sgn < 0 ? -H - RT : H, t1 = sgn < 0 ? -H : H + RT;
        if (!f.solid) { // sloped side stringer carrying the steps
          const us = f.u0 + DEP / slope;
          const yTop = (u) => f.y0 + (u - f.u0) * slope;
          fr.hexa("Metal_Dark", [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => { const u = i ? uEnd : us; return [u, j ? t1 : t0, yTop(u) - (k ? 0 : DEP)]; }))));
        }
        // posts every 4th step + tilted top and mid handrails (same language as the exterior stair)
        const barTop = (u) => f.y0 + f.riser + (u - f.u0) * slope + ROOF;
        const sideBar = (off) => rl.hexa(rail, [0, 1].map((i) => [0, 1].map((j) => [0, 1].map((k) => { const u = i ? uEnd : f.u0; return [u, j ? t1 : t0, barTop(u) - off - (k ? 0 : RT)]; }))));
        sideBar(0); sideBar(0.45);
        for (let k = 1; k <= f.n; k += 4) {
          const p = f.u0 + (k - 1) * f.tread + 0.06;
          rl.box(rail, p - RT / 2, p + RT / 2, t0, t1, f.y0 + (p - f.u0) * slope - (f.solid ? 0 : 0.02), barTop(p));
        }
      }
      log(`stair ${f.id}: ${f.n} steps, riser ${f.riser.toFixed(3)}, tread ${f.tread.toFixed(3)} (${((Math.atan(slope) * 180) / Math.PI).toFixed(1)}°), u ${f.u0.toFixed(2)}-${uEnd.toFixed(2)}, y ${f.y0.toFixed(2)}-${(f.y0 + f.n * f.riser).toFixed(2)}`);
    }
    // landings: T2 landing (replaces the removed raccordo core) and the T4 floor slab in front of the door
    fr.box("Metal_Dark", 10.8, 11.3, -H, H, 0, 2.66); st.box(tread, 10.8, 11.3, -H, H, 2.66, 2.7);
    fr.box("Metal_Dark", 19.84, 20.0, -0.5, 0.5, 8.1, 10.08); st.box(tread, 19.84, 20.0, -0.5, 0.5, 10.08, 10.12);
    emitNode(state, "AccessStairs_45_Steps", st);
    emitNode(state, "AccessStairs_45_Frame", fr);
    emitNode(state, "AccessStairs_45_Rail", rl);
    emitNode(state, "AccessStairs_45_LED", ld);
  }

  return state.bin;
}
