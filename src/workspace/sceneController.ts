import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { tuneMaterial } from "@/components/arena/prepareModel";
import { cloneState, emptyState, frame, isIdentity, localBox, transformWorldPoints, type Box, type EditState, type Vec3 } from "./editMath";
import { checkAgainst, checkSolidFromPositions, draftSolidsLocal, orientBlockOutward, solidTriangles, solidsToWorld, type CheckSolid, type Draft, type Warning } from "./draft";
import type { CompareMode, ViewName, WsComponent, WsData } from "./types";
import { TYPE_COLORS } from "./types";

type Part = { mesh: THREE.Mesh; raw: Float32Array; fixed: Float32Array; baseMat: THREE.Material; seat: boolean };
type Comp = {
  id: string; m: number; type: string; parts: Part[]; group: THREE.Group; box: Box | null; state: EditState;
  context: boolean; draft: boolean; ghost?: THREE.LineSegments[]; manualHidden: boolean; cs?: CheckSolid[];
};
export type ControllerEvents = { onSelect: (id: string | null) => void; onReady: () => void; onError: (m: string) => void; onPick?: (id: string) => void };
export type ViewTools = { xray: boolean; wire: "off" | "selected" | "all"; isolate: boolean; faceFix: boolean };
export const DRAFT_PREFIX = "NEW-";

/**
 * Isolated microsector scene: only the components of one microsector (+ optional neighbour context) are built from the rooftop GLB.
 * Geometry edits use src/workspace/editMath.ts, drafts use src/workspace/draft.ts — the same code as the asset pipeline — and are PREVIEW ONLY.
 *
 * Face orientation: the source blocks are exported single-sided although many faces wind inward, so three.js culls them from outside
 * (components look see-through / vanish at some angles). Every block is re-oriented outward here (`faceFix`); DoubleSide is never used.
 */
export class WorkspaceController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private comps = new Map<string, Comp>();
  private materialsByName = new Map<string, THREE.Material>();
  private contextBuilt = new Set<number>();
  private contextVisible = new Set<number>();
  private selectedId: string | null = null;
  private highlight = new THREE.Group();
  private compare: CompareMode = "after";
  private showSeats = true;
  private tools: ViewTools = { xray: false, wire: "off", isolate: false, faceFix: true };
  private hiddenTypes = new Set<string>();
  private dirty = true;
  private raf = 0;
  private ray = new THREE.Raycaster();
  private down = { x: 0, y: 0 };
  private disposed = false;
  private frames = 0;
  private readonly f: ReturnType<typeof frame>;
  private derived = new Map<string, THREE.Material>();
  private modeMats = new Map<string, THREE.Material>();
  private focusBox = new THREE.Box3();
  private clipPlane: THREE.Plane | null = null;
  private prims = new Map<string, THREE.Mesh[]>();
  private nodes = new Map<string, THREE.Object3D>();
  private draftsByKey = new Map<string, string>(); // key -> serialised draft (change detection)
  private microBox: { lo: Vec3; hi: Vec3 } | null = null;
  fixedTriangles = 0;

  constructor(private host: HTMLElement, readonly data: WsData, private ev: ControllerEvents) {
    this.f = frame(data.angleDeg);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.05, 400);
    this.scene.background = new THREE.Color("#0a0d16");
    const pmrem = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.95; pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight("#cfe4ff", "#241a3a", 1.5));
    const d1 = new THREE.DirectionalLight("#ffffff", 2.3); d1.position.set(-6, 22, 9); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight("#9fd0ff", 0.9); d2.position.set(10, 6, -8); this.scene.add(d2);
    const grid = new THREE.GridHelper(40, 40, "#25304a", "#151b2c"); grid.position.set(...(this.f.toWorld(13, 0, 0) as [number, number, number])); grid.position.y = -0.01; grid.name = "grid"; this.scene.add(grid);
    this.scene.add(this.highlight);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false; this.controls.minDistance = 0.12; this.controls.maxDistance = 120;
    this.controls.addEventListener("change", () => { this.updateClip(); this.invalidate(); });
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener("pointerup", (e) => { if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.pick(e); });
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const loop = () => { if (this.disposed) return; this.raf = requestAnimationFrame(loop); if (this.dirty) { this.dirty = false; this.renderer.render(this.scene, this.camera); this.frames++; } };
    loop();
  }
  /** near plane follows the distance to the orbit target: zooming into a small component never clips it */
  private updateClip() { const d = this.camera.position.distanceTo(this.controls.target); const near = Math.min(Math.max(d / 600, 0.005), 0.1); if (Math.abs(near - this.camera.near) > 1e-4) { this.camera.near = near; this.camera.updateProjectionMatrix(); } }

  // ------------------------------------------------------------------ loading
  async load() {
    const gltf = await new GLTFLoader().loadAsync(this.data.glb);
    gltf.scene.updateMatrixWorld(true);
    const seen = new Set<THREE.Material>();
    gltf.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) if (!seen.has(m)) { seen.add(m); tuneMaterial(m); this.materialsByName.set(m.name.replace(/__2sided$/, ""), m); } });
    gltf.scene.traverse((o) => {
      const name = o.userData?.name as string | undefined; if (name) this.nodes.set(name, o);
      if (!(o instanceof THREE.Mesh)) return;
      const nn = (o.userData?.name as string | undefined) ?? (o.parent?.userData?.name as string | undefined); if (!nn) return;
      const grp = o.parent && o.parent !== gltf.scene && o.parent.userData?.name === nn ? o.parent : null;
      if (grp) { if (!this.prims.has(nn)) this.prims.set(nn, grp.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)); } else this.prims.set(nn, [...(this.prims.get(nn) ?? []), o]);
    });
    for (const c of this.data.components.filter((c) => c.m === this.data.micro && c.present)) this.build(c, false);
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const c of this.data.components) if (c.m === this.data.micro && c.box) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c.box.lo[a]); hi[a] = Math.max(hi[a], c.box.hi[a]); }
    this.microBox = { lo, hi };
    this.computeFocus(); this.setView("perspective"); this.ev.onReady();
  }

  private addPart(arr: Part[], c: { id: string }, positions: number[], mat: THREE.Material, context: boolean, seat: boolean, blockSize: number) {
    const raw = new Float32Array(positions), fixed = raw.slice();
    if (!seat && blockSize === 36 && !(mat as THREE.Material & { transparent: boolean }).transparent) { for (let o = 0; o + 108 <= fixed.length; o += 108) this.fixedTriangles += orientBlockOutward(fixed, o); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute((this.tools.faceFix && !seat ? fixed : raw).slice(), 3));
    geo.computeVertexNormals();
    let m = mat;
    if (context) { m = mat.clone(); m.transparent = true; m.opacity = 0.2; m.depthWrite = false; m.needsUpdate = true; }
    const mesh = new THREE.Mesh(geo, m); mesh.userData.id = c.id; mesh.renderOrder = context ? 3 : 0; mesh.frustumCulled = false;
    arr.push({ mesh, raw, fixed, baseMat: m, seat });
  }
  private register(c: { id: string; m: number; type: string }, parts: Part[], context: boolean, draft: boolean) {
    if (!parts.length) return null;
    const group = new THREE.Group(); group.name = c.id; for (const p of parts) group.add(p.mesh);
    group.visible = !context || this.contextVisible.has(c.m);
    this.scene.add(group);
    const comp: Comp = { id: c.id, m: c.m, type: c.type, parts, group, box: null, state: emptyState(), context, draft, manualHidden: false };
    comp.box = c.type === "SE" ? null : localBox(this.flat(comp, false), this.data.angleDeg);
    this.comps.set(c.id, comp); return comp;
  }
  private flat(c: Comp, fixed: boolean) { const all = new Float32Array(c.parts.reduce((s, p) => s + p.raw.length, 0)); let k = 0; for (const p of c.parts) { all.set(!p.seat && (fixed || this.tools.faceFix) ? p.fixed : p.raw, k); k += p.raw.length; } return all; }

  private build(c: WsComponent, context: boolean) {
    const parts: Part[] = [];
    if (c.seatNode) {
      const o = this.nodes.get(c.seatNode); if (!o) return;
      o.updateWorldMatrix(true, true);
      o.traverse((ch) => {
        if (!(ch instanceof THREE.Mesh)) return;
        const g = ch.geometry, pos = g.attributes.position, idx = g.index, out: number[] = [], v = new THREE.Vector3(), n = idx ? idx.count : pos.count;
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(ch.matrixWorld); out.push(v.x, v.y, v.z); }
        this.addPart(parts, c, out, (Array.isArray(ch.material) ? ch.material[0] : ch.material) as THREE.Material, context, true, 0);
      });
    } else {
      const byPrim = new Map<string, { mesh: THREE.Mesh; out: number[] }>();
      for (const b of c.blocks) {
        const pm = this.prims.get(b.node)?.[b.primitive]; if (!pm) continue;
        const key = `${b.node}#${b.primitive}`; const e = byPrim.get(key) ?? { mesh: pm, out: [] }; byPrim.set(key, e);
        const g = pm.geometry, pos = g.attributes.position, idx = g.index!, v = new THREE.Vector3();
        for (let i = b.block * 36; i < b.block * 36 + 36; i++) { v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(pm.matrixWorld); e.out.push(v.x, v.y, v.z); }
      }
      for (const { mesh, out } of byPrim.values()) this.addPart(parts, c, out, (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material, context, false, 36);
    }
    this.register(c, parts, context, false);
  }

  // ------------------------------------------------------------------ drafts (new components, preview only)
  setDrafts(drafts: Draft[]) {
    const wanted = new Map(drafts.map((d) => [`${DRAFT_PREFIX}${d.key}`, d]));
    for (const [id, c] of [...this.comps]) if (c.draft && !wanted.has(id)) { this.removeComp(c); this.draftsByKey.delete(id); }
    for (const [id, d] of wanted) {
      const ser = JSON.stringify(d); if (this.draftsByKey.get(id) === ser) continue; this.draftsByKey.set(id, ser);
      const old = this.comps.get(id); if (old) this.removeComp(old);
      const solids = solidsToWorld(draftSolidsLocal(d), this.data.angleDeg);
      const byMat = new Map<string, number[]>();
      for (const s of solids) { const arr = byMat.get(s.material) ?? byMat.set(s.material, []).get(s.material)!; arr.push(...solidTriangles(s).pos); }
      const parts: Part[] = [];
      for (const [matName, pos] of byMat) {
        const base = this.materialsByName.get(matName) ?? this.materialsByName.get("Metal_Dark")!;
        const mat = Object.keys(d.appearance).length ? this.materialFor(base, { ...emptyState(), appearance: d.appearance }) : base;
        this.addPart(parts, { id }, pos, mat, false, false, 0);
      }
      const comp = this.register({ id, m: this.data.micro, type: d.type }, parts, false, true);
      if (comp) { comp.manualHidden = !!d.hidden; this.refreshVisibility(comp); this.applyComp(comp); }
    }
    if (this.selectedId && !this.comps.has(this.selectedId)) this.select(null); else this.rebuildHighlight();
    this.invalidate();
  }
  private removeComp(c: Comp) {
    this.scene.remove(c.group); c.ghost?.forEach((g) => { g.parent?.remove(g); g.geometry.dispose(); }); for (const p of c.parts) p.mesh.geometry.dispose(); this.comps.delete(c.id);
  }

  // ------------------------------------------------------------------ visibility / viewing tools
  setContext(micro: number, on: boolean) {
    if (!this.data.context.includes(micro)) return;
    if (on) { this.contextVisible.add(micro); if (!this.contextBuilt.has(micro)) { this.contextBuilt.add(micro); for (const c of this.data.components.filter((c) => c.m === micro && c.present)) this.build(c, true); } } else this.contextVisible.delete(micro);
    for (const c of this.comps.values()) if (c.context && c.m === micro) this.refreshVisibility(c);
    if (this.selectedId && !this.comps.get(this.selectedId)?.group.visible) this.select(null);
    this.invalidate();
  }
  private refreshVisibility(c: Comp) {
    if (c.context) { c.group.visible = this.contextVisible.has(c.m) && !this.tools.isolate; return; }
    const st = this.compare === "before" ? emptyState() : c.state;
    let v = !st.hidden && !c.manualHidden && !this.hiddenTypes.has(c.type) && (c.type !== "SE" || this.showSeats);
    if (c.draft && this.compare === "before") v = false;
    if (this.tools.isolate && this.selectedId && c.id !== this.selectedId) v = false;
    c.group.visible = v;
  }
  private refreshAllVisibility() { for (const c of this.comps.values()) this.refreshVisibility(c); this.rebuildHighlight(); this.invalidate(); }
  setShowSeats(on: boolean) { this.showSeats = on; this.refreshAllVisibility(); }
  setTypeVisibility(hidden: Set<string>) { this.hiddenTypes = hidden; this.refreshAllVisibility(); }
  setHidden(id: string, hidden: boolean) { const c = this.comps.get(id); if (!c) return; c.manualHidden = hidden; this.refreshVisibility(c); if (hidden && this.selectedId === id && !this.tools.isolate) { /* keep selection, outline stays off */ } this.rebuildHighlight(); this.invalidate(); }
  isHidden(id: string) { return !!this.comps.get(id)?.manualHidden; }
  showAll() { for (const c of this.comps.values()) c.manualHidden = false; this.refreshAllVisibility(); }
  hiddenIds() { return [...this.comps.values()].filter((c) => c.manualHidden).map((c) => c.id); }
  setTools(t: Partial<ViewTools>) {
    const faceChanged = t.faceFix !== undefined && t.faceFix !== this.tools.faceFix;
    this.tools = { ...this.tools, ...t };
    if (faceChanged) for (const c of this.comps.values()) for (const p of c.parts) if (!p.seat) { const a = p.mesh.geometry.attributes.position as THREE.BufferAttribute; (a.array as Float32Array).set(this.tools.faceFix ? p.fixed : p.raw); a.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); }
    for (const c of this.comps.values()) this.applyComp(c);
    this.refreshAllVisibility();
  }
  getTools() { return this.tools; }

  // ------------------------------------------------------------------ selection / highlight
  select(id: string | null) { this.selectedId = id; for (const c of this.comps.values()) this.applyComp(c); this.refreshAllVisibility(); this.ev.onSelect(id); }
  private rebuildHighlight() {
    for (const o of [...this.highlight.children]) { (o as THREE.Mesh).geometry?.dispose?.(); }
    this.highlight.clear();
    const c = this.selectedId ? this.comps.get(this.selectedId) : null; if (!c || !c.group.visible) return;
    for (const p of c.parts) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry, 20), new THREE.LineBasicMaterial({ color: c.context ? "#ffb347" : c.draft ? "#5cff9a" : "#ffe14d", depthTest: false, transparent: true }));
      e.renderOrder = 20; e.frustumCulled = false; this.highlight.add(e);
      const o = new THREE.Mesh(p.mesh.geometry, new THREE.MeshBasicMaterial({ color: c.draft ? "#5cff9a" : "#ffe14d", transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      o.renderOrder = 19; o.frustumCulled = false; this.highlight.add(o);
    }
  }
  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const meshes: THREE.Object3D[] = []; for (const c of this.comps.values()) if (c.group.visible) meshes.push(...c.parts.map((p) => p.mesh));
    const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    // picking must see the faces the user sees, regardless of culling: use a double-sided clone of the material only for the ray test
    for (const m of meshes as THREE.Mesh[]) { saved.set(m, m.material); m.material = this.pickMat(m.material as THREE.Material); }
    const hits = this.ray.intersectObjects(meshes, false).filter((h) => !this.clipPlane || this.clipPlane.distanceToPoint(h.point) >= 0);
    for (const [m, mat] of saved) m.material = mat;
    const first = hits.find((h) => !this.comps.get(h.object.userData.id)?.context) ?? hits[0];
    const id = first ? (first.object.userData.id as string) : null;
    this.select(id); if (id) this.ev.onPick?.(id);
  }
  private pickCache = new Map<THREE.Material, THREE.Material>();
  private pickMat(m: THREE.Material) { let p = this.pickCache.get(m); if (!p) { p = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); this.pickCache.set(m, p); } return p; }

  // ------------------------------------------------------------------ edit preview
  getBox(id: string) { return this.comps.get(id)?.box ?? null; }
  /** local box of the geometry as currently drawn (edits and drafts included) */
  currentBox(id: string): Box | null { const c = this.comps.get(id); return c ? localBox(this.flatNow(c), this.data.angleDeg) : null; }
  private flatNow(c: Comp) { const all = new Float32Array(c.parts.reduce((s, p) => s + p.raw.length, 0)); let k = 0; for (const p of c.parts) { all.set(p.mesh.geometry.attributes.position.array as Float32Array, k); k += p.raw.length; } return all; }
  setState(id: string, st: EditState) {
    const c = this.comps.get(id); if (!c) return;
    c.state = cloneState(st); c.cs = undefined; this.applyComp(c); this.refreshVisibility(c); if (id === this.selectedId) this.rebuildHighlight(); this.updateGhost(c); this.invalidate();
  }
  getState(id: string) { return this.comps.get(id)?.state ?? emptyState(); }
  private applyComp(c: Comp) {
    c.cs = undefined; // geometry may change below: drop the cached check solids
    const st = this.compare === "before" || c.context ? emptyState() : c.state;
    if (c.box && !c.context && !c.draft) {
      const all = this.flat(c, false);
      const geomId = !st.translate.some(Boolean) && !st.rotate.some(Boolean) && st.resize.du === null && st.resize.dt === null && st.resize.dy === null;
      const out = geomId ? all : transformWorldPoints(all, this.data.angleDeg, c.box, st);
      let k = 0;
      for (const p of c.parts) { const a = p.mesh.geometry.attributes.position as THREE.BufferAttribute; (a.array as Float32Array).set(out.subarray(k, k + p.raw.length)); a.needsUpdate = true; k += p.raw.length; p.mesh.geometry.computeVertexNormals(); p.mesh.geometry.computeBoundingSphere(); p.mesh.geometry.computeBoundingBox(); }
    }
    for (const p of c.parts) p.mesh.material = this.modeMaterial(c, p, c.context || c.draft ? emptyState() : st);
  }
  /** material actually drawn: appearance override -> x-ray / wireframe variants */
  private modeMaterial(c: Comp, p: Part, st: EditState): THREE.Material {
    const m: THREE.Material = c.context ? p.baseMat : this.materialFor(p.baseMat, st);
    const sel = c.id === this.selectedId;
    const wire = this.tools.wire === "all" || (this.tools.wire === "selected" && sel);
    if (wire) return this.variant(m, "wire", sel);
    if (this.tools.xray && !sel && !c.context) return this.variant(m, "xray", false);
    return m;
  }
  private variant(m: THREE.Material, mode: "wire" | "xray", sel: boolean): THREE.Material {
    const key = `${m.uuid}|${mode}|${sel}`; let v = this.modeMats.get(key); if (v) return v;
    v = m.clone() as THREE.MeshStandardMaterial;
    if (mode === "wire") { (v as THREE.MeshStandardMaterial).wireframe = true; v.transparent = false; v.depthWrite = true; if ((v as THREE.MeshStandardMaterial).emissive) { (v as THREE.MeshStandardMaterial).emissive.set(sel ? "#ffe14d" : "#7fd8ff"); (v as THREE.MeshStandardMaterial).emissiveIntensity = 1.2; } }
    else { v.transparent = true; v.opacity = 0.14; v.depthWrite = false; v.side = THREE.FrontSide; }
    v.needsUpdate = true; this.modeMats.set(key, v); return v;
  }
  private materialFor(base: THREE.Material, st: EditState): THREE.Material {
    if (!st.material && !Object.keys(st.appearance).length) return base;
    const key = `${base.uuid}|${st.material}|${JSON.stringify(st.appearance)}`;
    let m = this.derived.get(key); if (m) return m;
    const src = (st.material ? this.materialsByName.get(st.material) : null) ?? base;
    m = src.clone() as THREE.MeshStandardMaterial; const a = st.appearance;
    if (m instanceof THREE.MeshStandardMaterial) {
      if (a.color) m.color.set(a.color); if (a.emissive) m.emissive.set(a.emissive);
      if (a.emissiveIntensity !== undefined) m.emissiveIntensity = a.emissiveIntensity;
      if (a.roughness !== undefined) m.roughness = a.roughness; if (a.metalness !== undefined) m.metalness = a.metalness;
    }
    if (a.opacity !== undefined) { m.transparent = a.opacity < 1; m.opacity = a.opacity; m.depthWrite = a.opacity >= 1; }
    m.needsUpdate = true; this.derived.set(key, m); return m;
  }
  private updateGhost(c: Comp) {
    c.ghost?.forEach((g) => { g.parent?.remove(g); g.geometry.dispose(); }); c.ghost = undefined;
    if (this.compare !== "overlay" || c.context || c.draft || isIdentity(c.state)) return;
    c.ghost = c.parts.map((p) => { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute((this.tools.faceFix && !p.seat ? p.fixed : p.raw).slice(), 3)); const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color: "#ff8a1f", depthTest: false, transparent: true, opacity: 0.9 })); l.renderOrder = 18; l.frustumCulled = false; this.scene.add(l); return l; });
  }
  setCompare(mode: CompareMode) { this.compare = mode; for (const c of this.comps.values()) { this.applyComp(c); this.refreshVisibility(c); this.updateGhost(c); } this.rebuildHighlight(); this.invalidate(); }
  getCompare() { return this.compare; }

  // ------------------------------------------------------------------ geometry checks (intersections / alignment)
  private solidsOf(c: Comp): CheckSolid[] {
    if (c.cs) return c.cs;
    const out: CheckSolid[] = [];
    for (const p of c.parts) {
      const pos = p.mesh.geometry.attributes.position.array as Float32Array;
      if (p.seat) { const b = new THREE.Box3().setFromBufferAttribute(p.mesh.geometry.attributes.position as THREE.BufferAttribute); const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z); const [a, d] = [b.min, b.max]; const cc = [v(a.x, a.y, a.z), v(d.x, a.y, a.z), v(d.x, a.y, d.z), v(a.x, a.y, d.z), v(a.x, d.y, a.z), v(d.x, d.y, a.z), v(d.x, d.y, d.z), v(a.x, d.y, d.z)];
        const q = (i: number, j: number, k: number) => [...cc[i].toArray(), ...cc[j].toArray(), ...cc[k].toArray()]; const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
        out.push(checkSolidFromPositions(c.id, faces.flatMap(([i, j, k]) => q(i, j, k)))); continue; }
      for (let o = 0; o + 108 <= pos.length; o += 108) out.push(checkSolidFromPositions(c.id, pos.subarray(o, o + 108)));
    }
    c.cs = out; return out;
  }
  /** Intersection + alignment warnings of one component against every other built component (seats as bounding boxes). */
  warnings(id: string): Warning[] {
    const c = this.comps.get(id); if (!c || c.type === "SE") return [];
    const others: CheckSolid[] = []; const seatOwners = new Set<string>();
    for (const o of this.comps.values()) { if (o === c || o.context && !this.contextVisible.has(o.m) || o.manualHidden || o.state.hidden) continue; if (o.type === "SE") seatOwners.add(o.id); others.push(...this.solidsOf(o)); }
    return checkAgainst(this.solidsOf(c), others, { seatOwners, microBox: this.microBox ?? undefined }).filter((w, i, a) => a.findIndex((x) => x.text === w.text) === i);
  }

  // ------------------------------------------------------------------ camera
  private computeFocus() { this.focusBox.makeEmpty(); for (const c of this.comps.values()) if (!c.context && !c.draft) for (const p of c.parts) { p.mesh.geometry.computeBoundingBox(); this.focusBox.union(p.mesh.geometry.boundingBox!); } }
  setView(view: ViewName, boxOverride?: THREE.Box3) {
    const b = boxOverride ?? this.focusBox, ctr = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    const L = this.f.toLocal(ctr.x, ctr.y, ctr.z);
    const d = (size.length() / 2 / Math.tan(((this.camera.fov * Math.PI) / 180) / 2)) * 1.05 + 1;
    const at = (du: number, dt: number, dy: number) => { const p = this.f.toWorld(L[0] + du, L[1] + dt, L[2] + dy); return new THREE.Vector3(p[0], p[1], p[2]); };
    this.camera.up.set(0, 1, 0);
    if (view === "perspective") this.camera.position.copy(at(-d * 0.72, -d * 0.45, d * 0.45));
    else if (view === "front") this.camera.position.copy(at(-d, 0, d * 0.12));
    else if (view === "side") this.camera.position.copy(at(0, d, d * 0.12));
    else { this.camera.position.copy(at(0, 0, d)); this.camera.up.copy(new THREE.Vector3(...(this.f.toWorld(1, 0, 0) as [number, number, number]))); }
    this.controls.target.copy(ctr); this.controls.update(); this.updateClip(); this.invalidate();
  }
  frameSelection() {
    const c = this.selectedId ? this.comps.get(this.selectedId) : null; if (!c) return;
    const b = new THREE.Box3(); for (const p of c.parts) { p.mesh.geometry.computeBoundingBox(); b.union(p.mesh.geometry.boundingBox!); }
    const ctr = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()), r = Math.max(size.length() * 0.9, 1.0);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(ctr); this.camera.position.copy(ctr.clone().add(dir.multiplyScalar(r * 2.2))); this.controls.update(); this.updateClip(); this.invalidate();
  }
  /** Turns the camera around the orbit target to the given azimuth (about +y, degrees) and elevation, keeping the distance. */
  orbitTo(azDeg: number, elDeg = 25) {
    const t = this.controls.target, d = this.camera.position.distanceTo(t), a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180;
    this.camera.up.set(0, 1, 0); this.camera.position.set(t.x + d * Math.cos(e) * Math.cos(a), t.y + d * Math.sin(e), t.z + d * Math.cos(e) * Math.sin(a)); this.controls.update(); this.updateClip(); this.invalidate();
  }
  setSection(on: boolean) {
    if (on) { const n = this.f.toWorld(0, 1, 0); this.clipPlane = new THREE.Plane(new THREE.Vector3(-n[0], 0, -n[2]).normalize(), 0.02); } else this.clipPlane = null;
    this.renderer.clippingPlanes = this.clipPlane ? [this.clipPlane] : []; this.invalidate();
  }
  /** Sector-local position of the orbit target (where new components are created). */
  targetLocal(): Vec3 { const t = this.controls.target; return this.f.toLocal(t.x, t.y, t.z); }

  // ------------------------------------------------------------------ misc
  invalidate() { this.dirty = true; }
  private resize() { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.invalidate(); }
  frameCount() { return this.frames; }
  screenshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL("image/png"); }
  componentIds(micro?: number) { return [...this.comps.values()].filter((c) => (micro === undefined || c.m === micro)).map((c) => c.id); }
  visibleIds() { return [...this.comps.values()].filter((c) => c.group.visible).map((c) => c.id); }
  typeColor(t: string) { return TYPE_COLORS[t] ?? "#ffffff"; }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.controls.dispose();
    for (const c of this.comps.values()) for (const p of c.parts) p.mesh.geometry.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
