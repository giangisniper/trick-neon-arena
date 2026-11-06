#!/usr/bin/env node
/**
 * Visibility audit (read-only): why do components "disappear" when the camera rotates?
 * For every component of a sector/microsector the geometry of the rooftop GLB is rendered ALONE (orthographic, flat colour)
 * from 24 azimuths x 3 elevations twice: with the GLB's own culling (FrontSide, like the arena) and with DoubleSide (reference).
 * A component whose FrontSide coverage is smaller than DoubleSide has faces that are culled from the outside = inward-wound faces.
 *   node scripts/audit-component-visibility.mjs [C45 3] [--fixed]     (--fixed: re-orient inward faces first, as the workspace does)
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const sector = process.argv[2]?.startsWith("--") ? "C45" : process.argv[2] ?? "C45", micro = +(process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : 3);
const fixed = process.argv.includes("--fixed");
const ws = JSON.parse(fs.readFileSync(path.join(root, `public/data/workspace-${sector}-M${micro}.json`), "utf8"));
const comps = ws.components.filter((c) => c.m === micro && c.present && !c.seatNode);
const page = `<!doctype html><meta charset=utf8><body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">
import * as THREE from "three"; import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const D = await (await fetch("/ws.json")).json(); const FIX = ${fixed};
const gltf = await new GLTFLoader().loadAsync("/public/models/arena_rooftop.web.glb"); gltf.scene.updateMatrixWorld(true);
const nodes = new Map(); gltf.scene.traverse((o) => { const n = o.userData?.name; if (n) nodes.set(n, o); });
const prims = (name) => { const o = nodes.get(name); return o.isMesh ? [o] : o.children.filter((c) => c.isMesh); };
function tris(c) { const out = []; const v = new THREE.Vector3(); for (const b of c.blocks) { const pm = prims(b.node)[b.primitive]; const g = pm.geometry, pos = g.attributes.position, idx = g.index; const pts = [];
  for (let i = b.block * 36; i < b.block * 36 + 36; i++) { v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(pm.matrixWorld); pts.push(v.x, v.y, v.z); }
  if (FIX) { const ctr = [0, 0, 0]; const seen = new Map(); for (let i = 0; i < 36; i++) seen.set(idx.getX(b.block * 36 + i), [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]]); for (const p of seen.values()) for (let a = 0; a < 3; a++) ctr[a] += p[a] / seen.size;
    for (let t = 0; t < 12; t++) { const A = pts.slice(9 * t, 9 * t + 3), B = pts.slice(9 * t + 3, 9 * t + 6), C = pts.slice(9 * t + 6, 9 * t + 9); const e1 = B.map((x, i) => x - A[i]), e2 = C.map((x, i) => x - A[i]); const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const f = [0, 1, 2].map((i) => (A[i] + B[i] + C[i]) / 3 - ctr[i]);
      if (n[0] * f[0] + n[1] * f[1] + n[2] * f[2] < 0) { for (let k = 0; k < 3; k++) { const tmp = pts[9 * t + 3 + k]; pts[9 * t + 3 + k] = pts[9 * t + 6 + k]; pts[9 * t + 6 + k] = tmp; } } } }
  out.push(...pts); } return new Float32Array(out); }
const W = 160; const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); renderer.setSize(W, W); renderer.setClearColor(0, 1);
const px = new Uint8Array(W * W * 4);
function coverage(arr, side, dir, up) { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(arr, 3)); geo.computeBoundingSphere(); const s = geo.boundingSphere; const sc = new THREE.Scene(); sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side })));
  const r = s.radius * 1.05; const cam = new THREE.OrthographicCamera(-r, r, r, -r, 0.01, s.radius * 6); cam.position.copy(s.center.clone().add(dir.clone().multiplyScalar(s.radius * 3))); cam.up.copy(up); cam.lookAt(s.center); renderer.render(sc, cam); renderer.getContext().readPixels(0, 0, W, W, renderer.getContext().RGBA, renderer.getContext().UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 128) n++; geo.dispose(); return n; }
window.audit = (id) => { const c = D.find((x) => x.id === id); const arr = tris(c); let worst = 1, worstView = null, holes = 0, views = 0;
  for (const el of [-55, -20, 20, 55, 85]) for (let az = 0; az < 360; az += 15) { const a = az * Math.PI / 180, e = el * Math.PI / 180; const dir = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); const up = Math.abs(el) > 80 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const f = coverage(arr, THREE.FrontSide, dir, up), d = coverage(arr, THREE.DoubleSide, dir, up); views++; if (d > 20) { const q = f / d; if (q < 0.995) holes++; if (q < worst) { worst = q; worstView = [az, el]; } } }
  return { views, holes, worst, worstView }; };
window.ready = true;</script>`;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/") { res.setHeader("content-type", "text/html"); return res.end(page); }
  if (url === "/ws.json") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify(comps)); }
  const f = path.join(root, url); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader("content-type", { ".mjs": "text/javascript", ".js": "text/javascript", ".glb": "model/gltf-binary" }[path.extname(f)] ?? "application/octet-stream"); fs.createReadStream(f).pipe(res);
}).listen(3219);
const { chromium } = createRequire(import.meta.url)(execSync("npm root -g").toString().trim() + "/playwright");
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const pg = await b.newPage(); pg.on("pageerror", (e) => console.log("pageerror", e.message));
await pg.goto("http://localhost:3219/"); await pg.waitForFunction(() => window.ready, null, { timeout: 280000 });
let bad = 0, totalHoles = 0; const rows = [];
for (const c of comps) { const r = await pg.evaluate((id) => window.audit(id), c.id); if (r.holes) { bad++; totalHoles += r.holes; } rows.push({ id: c.id, ...r }); }
rows.sort((a, b) => b.holes - a.holes);
console.log(`${fixed ? "AFTER orientation fix" : "BEFORE (GLB culling as in the arena)"}: ${sector}-M${micro}: ${comps.length} components x ${rows[0]?.views} views`);
console.log(`components with see-through faces (FrontSide coverage < 99.5% of DoubleSide): ${bad}; views affected: ${totalHoles}`);
for (const r of rows.slice(0, 8)) console.log(" ", r.id.padEnd(14), `holes in ${r.holes}/${r.views} views, worst coverage ${(r.worst * 100).toFixed(1)}% at az/el ${r.worstView}`);
await b.close(); server.close();
