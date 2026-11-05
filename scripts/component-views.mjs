#!/usr/bin/env node
/**
 * Annotated component views (read-only). For each catalogued microsector: front / side (section at t = 0) / top / perspective views of the
 * REAL web-GLB geometry, components coloured by type, numbered callouts (numbers = the # column of CATALOGUE.md), neighbours as ghosts.
 *   node scripts/component-views.mjs [C45-M3 ...]
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "docs/components");
const cat = JSON.parse(fs.readFileSync(path.join(dir, "catalogue.json"), "utf8")).components;
const wanted = process.argv.slice(2);
const SCOPE = [["C45", 3], ["C45", 2], ["S00", 3], ["S00", 2]].filter(([s, m]) => !wanted.length || wanted.includes(`${s}-M${m}`));
const ANG = { S00: 0, C45: 45, S90: 90, C135: 135, S180: 180, C225: 225, C315: 315 };
const COL = { RG: "#ffb347", PA: "#d9a066", CR: "#ffd166", MV: "#6c8ebf", MO: "#8f6cbf", PV: "#3ddc97", SC: "#4aa3ff", PL: "#31e0e0", CL: "#ff7f7f", TR: "#b8b8c8", VT: "#7fe0ff", CP: "#8ca0c0", NE: "#ff4fd8", PO: "#ff9a3d", SE: "#cfd8ff" };
// ---- block map: web GLB node/primitive/block -> component index
const blockMap = {}; const seatMap = {};
cat.forEach((c, i) => {
  if (c.type === "SE") { seatMap[c.source.node] = i; return; }
  const add = (n, p, b) => (((blockMap[n] ??= {})[p] ??= {})[b] = i);
  if (c.kind === "prototype") c.source.blocks.forEach((b) => add(b.node, b.primitive, b.block));
  else if (c.web?.node) add(c.web.node, c.web.primitive, c.web.block);
});
const meta = cat.map((c) => ({ id: c.id, s: c.sector, m: +c.microsector.slice(1), t: c.type, lo: c.bbox.local.lo, hi: c.bbox.local.hi, present: c.kind === "seat" || c.kind === "prototype" || !!c.web?.node }));
const page = `<!doctype html><meta charset=utf8><body style="margin:0;background:#07090f;position:relative"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<canvas id=ov style="position:absolute;left:0;top:0;pointer-events:none"></canvas>
<script type="module">
import * as THREE from "three"; import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const D = await (await fetch("/data.json")).json(); const { meta, blockMap, seatMap, COL, ANG } = D;
const W = 1280, H = 800;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(W, H); renderer.localClippingEnabled = true; document.body.prepend(renderer.domElement);
const ov = document.getElementById("ov"); ov.width = W; ov.height = H; const g2 = ov.getContext("2d");
const gltf = await new GLTFLoader().loadAsync("/public/models/arena_rooftop.web.glb"); gltf.scene.updateMatrixWorld(true);
const groups = new Map(); const ctx = [];
const nameOf = (o) => { while (o) { if (o.userData?.name) return o.userData.name; o = o.parent; } return ""; };
const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
gltf.scene.traverse((o) => {
  if (!o.isMesh) return; const name = nameOf(o); const grp = o.parent && o.parent !== gltf.scene && o.parent.userData?.name === name ? o.parent : null;
  const prim = grp ? grp.children.filter((c) => c.isMesh).indexOf(o) : 0; const g = o.geometry, pos = g.attributes.position, idx = g.index; const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    let ci = seatMap[name]; if (ci === undefined) ci = blockMap[name]?.[prim]?.[Math.floor(i / 36)] ?? -1;
    const arr = ci >= 0 ? (groups.get(ci) ?? groups.set(ci, []).get(ci)) : ctx;
    for (let j = 0; j < 3; j++) { v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld); arr.push(v[j].x, v[j].y, v[j].z); }
  }
});
const F = (ang) => { const a = ang * Math.PI / 180, ux = Math.cos(a), uz = Math.sin(a); return { u: new THREE.Vector3(ux, 0, uz), t: new THREE.Vector3(-uz, 0, ux), w: (u, t, y) => new THREE.Vector3(u * ux - t * uz, y, u * uz + t * ux) }; };
const mat = (c, o = 1, e = 0) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, flatShading: true, transparent: o < 1, opacity: o, depthWrite: o >= 1, roughness: 0.55, metalness: 0.1, emissive: c, emissiveIntensity: e });
const geo = (a) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g; };
window.render = (sector, micro, view, callouts, title) => {
  const f = F(ANG[sector]); const scene = new THREE.Scene(); scene.background = new THREE.Color("#07090f");
  scene.add(new THREE.HemisphereLight("#ffffff", "#445", 1.6)); const dl = new THREE.DirectionalLight("#fff", 2.4); dl.position.set(-6, 30, 8); scene.add(dl);
  const sel = meta.map((c, i) => [c, i]).filter(([c]) => c.s === sector && c.m === micro && c.present);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const [c] of sel) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.lo[a]); hi[a] = Math.max(hi[a], c.hi[a]); }
  const ghost = [], far = [];
  for (const [ci, arr] of groups) { const c = meta[ci]; if (c.s === sector && c.m === micro) { const mesh = new THREE.Mesh(geo(arr), mat(COL[c.t], c.t === "VT" ? 0.5 : 1, c.t === "NE" ? 0.9 : 0.12)); mesh.renderOrder = 1; scene.add(mesh);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), new THREE.LineBasicMaterial({ color: "#05070c" })); e.renderOrder = 2; scene.add(e); }
    else if (c.s === sector) ghost.push(...arr); else far.push(...arr); }
  const gm = new THREE.Mesh(geo(ghost), mat("#6b7ca8", 0.16)); gm.renderOrder = 5; scene.add(gm);
  const cx = []; const R = 22; for (let i = 0; i < ctx.length; i += 9) { const x = ctx[i], z = ctx[i + 2]; if (Math.hypot(x - f.w(14, 0, 0).x, z - f.w(14, 0, 0).z) < 16) cx.push(...ctx.slice(i, i + 9)); }
  const cm = new THREE.Mesh(geo(cx), mat("#44506e", 0.07)); cm.renderOrder = 6; scene.add(cm);
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const asp = W / H; let cam; renderer.clippingPlanes = [];
  const ortho = (cw, ch) => { const k = Math.max(cw / asp, ch) * 0.58; return new THREE.OrthographicCamera(-k * asp, k * asp, k, -k, 0.1, 400); };
  const look = (c, p, t, up) => { c.position.copy(p); c.up.copy(up); c.lookAt(t); c.updateMatrixWorld(true); c.updateProjectionMatrix(); return c; };
  const center = f.w(...mid), up = new THREE.Vector3(0, 1, 0);
  if (view === "front") { cam = look(ortho(ext[1] * 1.15, ext[2] * 1.2), f.w(mid[0] - 40, mid[1], mid[2]), center, up); }
  else if (view === "side") { cam = look(ortho(ext[0] * 1.15, ext[2] * 1.2), f.w(mid[0], 40, mid[2]), f.w(mid[0], 0, mid[2]), up); renderer.clippingPlanes = [new THREE.Plane(f.t.clone().negate(), 0.02)]; }
  else if (view === "top") { cam = look(ortho(ext[1] * 1.15, ext[0] * 1.15), f.w(mid[0], mid[1], 80), center, f.u.clone()); }
  else { cam = new THREE.PerspectiveCamera(48, asp, 0.1, 400); look(cam, f.w(lo[0] - 7, mid[1] - Math.min(5, ext[1] * 0.35) - 1.5, hi[2] + 3.2), center, up); }
  renderer.render(scene, cam);
  // ---- callouts
  g2.clearRect(0, 0, W, H); g2.font = "bold 12px Helvetica, Arial"; g2.textAlign = "center"; g2.textBaseline = "middle";
  const placed = []; const proj = (p) => { const q = p.clone().project(cam); return [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H]; };
  const offs = [[0, 0]]; for (const r of [15, 28, 42, 58, 76]) for (let k = 0; k < 10; k++) offs.push([Math.cos(k * 0.628 + r) * r, Math.sin(k * 0.628 + r) * r]);
  for (const it of callouts) {
    const cs = it.ids.map((id) => meta.findIndex((c) => c.id === id)).map((i) => meta[i]).filter((c) => c.present); if (!cs.length) continue;
    const pc = cs.reduce((s, c) => [s[0] + (c.lo[0] + c.hi[0]) / 2, s[1] + (c.lo[1] + c.hi[1]) / 2, s[2] + (c.lo[2] + c.hi[2]) / 2], [0, 0, 0]).map((x) => x / cs.length);
    const [px, py] = proj(f.w(...pc)); if (px < 8 || px > W - 8 || py < 24 || py > H - 8) continue;
    let best = offs[0]; for (const o of offs) { const x = px + o[0], y = py + o[1]; if (x < 12 || x > W - 12 || y < 28 || y > H - 12) continue; if (placed.every((p) => Math.hypot(p[0] - x, p[1] - y) > 23)) { best = o; break; } }
    const x = px + best[0], y = py + best[1]; placed.push([x, y]);
    if (best[0] || best[1]) { g2.strokeStyle = "rgba(255,255,255,0.7)"; g2.lineWidth = 1; g2.beginPath(); g2.moveTo(px, py); g2.lineTo(x, y); g2.stroke(); g2.fillStyle = "#fff"; g2.beginPath(); g2.arc(px, py, 2.2, 0, 7); g2.fill(); }
    g2.fillStyle = COL[it.type]; g2.strokeStyle = "#05070c"; g2.lineWidth = 1.5;
    if (it.type === "SE") { g2.beginPath(); g2.rect(x - 11, y - 9, 22, 18); g2.fill(); g2.stroke(); } else { g2.beginPath(); g2.arc(x, y, 10.5, 0, 7); g2.fill(); g2.stroke(); }
    g2.fillStyle = "#05070c"; g2.fillText(String(it.n), x, y + 0.5);
  }
  g2.textAlign = "left"; g2.fillStyle = "#fff"; g2.font = "bold 16px Helvetica, Arial"; g2.fillText(title, 16, 22);
  g2.font = "12px Helvetica, Arial"; g2.fillStyle = "#9aa6c0"; g2.fillText("numbers = # in CATALOGUE.md · coloured by type · ghost = neighbouring microsectors · axes seen from the pit: u outward, t right, y up", 16, H - 12);
};
window.ready = true;
</script>`;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/") { res.setHeader("content-type", "text/html"); return res.end(page); }
  if (url === "/data.json") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ meta, blockMap, seatMap, COL, ANG })); }
  const f = path.join(root, url); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  const ct = { ".mjs": "text/javascript", ".js": "text/javascript", ".glb": "model/gltf-binary" }[path.extname(f)] ?? "application/octet-stream"; res.setHeader("content-type", ct); fs.createReadStream(f).pipe(res);
}).listen(3218);
const { chromium } = createRequire(import.meta.url)(execSync("npm root -g").toString().trim() + "/playwright");
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
pg.on("console", (m) => { if (m.type() === "error") console.log("page:", m.text()); }); pg.on("pageerror", (e) => console.log("pageerror:", e.message));
await pg.goto("http://localhost:3218/"); await pg.waitForFunction(() => window.ready, null, { timeout: 280000 });
const TITLE = { 2: "T1–T2 transition", 3: "T2 seating" };
for (const [sector, m] of SCOPE) {
  const callouts = JSON.parse(fs.readFileSync(path.join(dir, `${sector}-M${m}`, "callouts.json"), "utf8"));
  for (const view of process.env.LEGEND_ONLY ? [] : ["front", "side", "top", "perspective"]) {
    await pg.evaluate(([s, mm, v, co, t]) => window.render(s, mm, v, co, t), [sector, m, view, callouts, `${sector} · M${m} ${TITLE[m]} — ${view === "side" ? "side section (cut at t = 0, seen from the right)" : view === "front" ? "front view (from the pit)" : view === "top" ? "top-down view" : "perspective"}`]);
    await pg.screenshot({ path: path.join(dir, `${sector}-M${m}`, `${view}.png`) }); console.log("shot", sector, m, view);
  }
  // legend sheet
  const items = callouts.map((it) => { const first = cat.find((c) => c.id === it.ids[0]); return { n: it.n, type: it.type, ids: it.ids.length > 1 ? `${it.ids[0]} … ${it.ids[it.ids.length - 1]} (${it.ids.length})` : it.ids[0], d: (it.ids.length > 1 ? `seat row of ${it.ids.length} seats (first: ${first.source.node})` : first.description) + (first.status.startsWith("removed") ? " — removed in the rooftop GLB (kept for reference)" : "") }; });
  const html = `<body style="margin:0;background:#0b0d14;color:#dde;font:13px Helvetica,Arial"><div style="padding:14px 18px"><h3 style="margin:0 0 8px">${sector} · M${m} ${TITLE[m]} — legend (# = callout number)</h3><div style="columns:2;column-gap:28px">${items.map((i) => `<div style="break-inside:avoid;display:flex;gap:8px;margin:2px 0"><span style="min-width:24px;height:20px;border-radius:${i.type === "SE" ? 3 : 10}px;background:${COL[i.type]};color:#05070c;font-weight:700;text-align:center;line-height:20px">${i.n}</span><b style="min-width:150px;color:#9cf">${i.ids}</b><span>${i.d}</span></div>`).join("")}</div></div>`;
  const lp = await b.newPage({ viewport: { width: 1280, height: 200 } }); await lp.setContent(html); await lp.screenshot({ path: path.join(dir, `${sector}-M${m}`, "legend.png"), fullPage: true }); await lp.close();
}
await b.close(); server.close();
