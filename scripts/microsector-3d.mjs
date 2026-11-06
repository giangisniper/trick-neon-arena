#!/usr/bin/env node
/**
 * 3-D microsector views (read-only): loads the web GLB in a headless browser, recolours the triangles of two sectors by microsector
 * (other sectors are faint grey context) and takes screenshots. Nothing is written to any asset.
 *   node scripts/microsector-3d.mjs <outDir>
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "docs/proposals/microsectors/3d"));
fs.mkdirSync(out, { recursive: true });
const types = { ".mjs": "text/javascript", ".js": "text/javascript", ".glb": "model/gltf-binary", ".html": "text/html" };
const page = `<!doctype html><meta charset=utf8><body style="margin:0;background:#07090f"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MICRO, classify, SEAT_TIER } from "/scripts/lib/microsectors.mjs";
const SECT = [{ k: 1, ang: 45 }, { k: 0, ang: 0 }]; // 45° corner, 0° side
const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(W, H); document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color("#07090f");
scene.add(new THREE.HemisphereLight("#ffffff", "#334", 1.4)); const dl = new THREE.DirectionalLight("#fff", 2.2); dl.position.set(5, 30, 10); scene.add(dl);
const cam = new THREE.PerspectiveCamera(55, W / H, 0.05, 300);
const gltf = await new GLTFLoader().loadAsync("/public/models/arena_rooftop.web.glb");
const buckets = new Map(); // key -> {pos:[], mat}
const mats = {};
const mk = (key, color, opacity) => (mats[key] ??= new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, flatShading: true, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, roughness: 0.6, metalness: 0.1, emissive: color, emissiveIntensity: opacity >= 1 ? 0.18 : 0 }));
const bucket = (key, color, opacity) => { if (!buckets.has(key)) buckets.set(key, { pos: [], mat: mk(key, color, opacity) }); return buckets.get(key).pos; };
const nameOf = (o) => { while (o) { if (o.userData?.name) return o.userData.name; o = o.parent; } return ""; };
const sectorOf = (x, z) => Math.round(((Math.atan2(z, x) * 180 / Math.PI + 360) % 360) / 45) % 8;
gltf.scene.updateMatrixWorld(true);
const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
gltf.scene.traverse((o) => {
  if (!o.isMesh) return; const name = nameOf(o).replace(/_\\d+$/, (m) => (/^(Access|Spectator)/.test(nameOf(o)) ? m : "")); const real = nameOf(o);
  const g = o.geometry, pos = g.attributes.position, idx = g.index; const n = idx ? idx.count : pos.count;
  const seat = /^(T\\d)-/.exec(real);
  for (let i = 0; i < n; i += 3) {
    for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld);
    const cx = (v[0].x + v[1].x + v[2].x) / 3, cy = (v[0].y + v[1].y + v[2].y) / 3, cz = (v[0].z + v[1].z + v[2].z) / 3;
    if (Math.hypot(cx, cz) < 6 && !seat) { /* pit floor etc: context */ }
    const k = sectorOf(cx, cz), s = SECT.find((q) => q.k === k);
    let id = 0, key = "ctx", color = "#2b3040", op = 0.22;
    if (s) {
      const th = s.ang * Math.PI / 180, u = cx * Math.cos(th) + cz * Math.sin(th), t = -cx * Math.sin(th) + cz * Math.cos(th);
      id = seat ? SEAT_TIER[seat[1]] : classify(real, u, t, cy);
      if (id) { const m = MICRO[id - 1]; key = m.key + (seat ? "s" : ""); color = seat ? new THREE.Color(m.color).lerp(new THREE.Color("#ffffff"), 0.45).getStyle() : m.color; op = 1; }
    }
    const arr = bucket(key, color, op);
    for (let j = 0; j < 3; j++) arr.push(v[j].x, v[j].y, v[j].z);
  }
});
for (const [key, b] of buckets) { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3)); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, b.mat); m.renderOrder = key === "ctx" ? 5 : 0; scene.add(m); }
window.__counts = Object.fromEntries([...buckets].map(([k, b]) => [k, b.pos.length / 9]));
window.shot = (ang, p) => { const th = ang * Math.PI / 180, ux = Math.cos(th), uz = Math.sin(th), tx = -uz, tz = ux; const w = (u, t, y) => new THREE.Vector3(u * ux + t * tx, y, u * uz + t * tz);
  cam.position.copy(w(p.u, p.t, p.y)); cam.up.set(0, 1, 0); cam.lookAt(w(p.tu, p.tt, p.ty)); if (p.fov) cam.fov = p.fov; else cam.fov = 55; cam.updateProjectionMatrix(); renderer.render(scene, cam); };
window.ready = true;
</script>`;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/") { res.setHeader("content-type", "text/html"); return res.end(page); }
  const f = path.join(root, url.startsWith("/public/") ? url : url);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader("content-type", types[path.extname(f)] ?? "application/octet-stream"); fs.createReadStream(f).pipe(res);
}).listen(3217);
const { chromium } = createRequire(import.meta.url)(execSync("npm root -g").toString().trim() + "/playwright");
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const pg = await b.newPage({ viewport: { width: 1100, height: 650 } });
pg.on("console", (m) => { if (m.type() === "error") console.log("page:", m.text()); });
await pg.goto("http://localhost:3217/"); await pg.waitForFunction(() => window.ready, null, { timeout: 240000 });
console.log("triangles per bucket:", JSON.stringify(await pg.evaluate(() => window.__counts)));
const views = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "microsector-views.json"), "utf8"));
for (const v of views) { await pg.evaluate(([a, p]) => window.shot(a, p), [v.ang, v]); await pg.screenshot({ path: path.join(out, v.name + ".png") }); console.log("shot", v.name); }
await b.close(); server.close();
