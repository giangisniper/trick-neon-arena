import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { tuneMaterial } from "@/components/arena/prepareModel";
import { cloneState, emptyState, frame, isIdentity, localBox, transformWorldPoints, type Box, type EditState } from "./editMath";
import type { CompareMode, ViewName, WsComponent, WsData } from "./types";
import { TYPE_COLORS } from "./types";

type Part = { mesh: THREE.Mesh; base: Float32Array; baseMat: THREE.Material };
type Comp = {
  data: WsComponent; parts: Part[]; group: THREE.Group; box: Box | null; state: EditState;
  context: boolean; ghost?: THREE.LineSegments[];
};
export type ControllerEvents = { onSelect: (id: string | null) => void; onReady: () => void; onError: (m: string) => void; onPick?: (id: string) => void };

/**
 * Isolated microsector scene: only the components of one microsector (+ optional neighbour context) are built from the rooftop GLB.
 * Geometry edits use src/workspace/editMath.ts, the same maths as the asset pipeline, and are PREVIEW ONLY (the GLB is never written).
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
  private root: THREE.Object3D | null = null;
  private selectedId: string | null = null;
  private highlight = new THREE.Group();
  private compare: CompareMode = "after";
  private showSeats = true;
  private dirty = true;
  private raf = 0;
  private ray = new THREE.Raycaster();
  private down = { x: 0, y: 0 };
  private disposed = false;
  private frames = 0;
  private readonly f: ReturnType<typeof frame>;
  private derived = new Map<string, THREE.Material>();
  private focusBox = new THREE.Box3();
  private clipPlane: THREE.Plane | null = null;

  constructor(private host: HTMLElement, readonly data: WsData, private ev: ControllerEvents) {
    this.f = frame(data.angleDeg);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.05, 300);
    this.scene.background = new THREE.Color("#0a0d16");
    const pmrem = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.95; pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight("#cfe4ff", "#241a3a", 1.5));
    const d1 = new THREE.DirectionalLight("#ffffff", 2.3); d1.position.set(-6, 22, 9); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight("#9fd0ff", 0.9); d2.position.set(10, 6, -8); this.scene.add(d2);
    const grid = new THREE.GridHelper(40, 40, "#25304a", "#151b2c"); grid.position.set(...(this.f.toWorld(13, 0, 0) as [number, number, number])); grid.position.y = -0.01; grid.name = "grid"; this.scene.add(grid);
    this.scene.add(this.highlight);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false; this.controls.addEventListener("change", () => this.invalidate());
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener("pointerup", (e) => { if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.pick(e); });
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const loop = () => { if (this.disposed) return; this.raf = requestAnimationFrame(loop); if (this.dirty) { this.dirty = false; this.renderer.render(this.scene, this.camera); this.frames++; } };
    loop();
  }

  // ------------------------------------------------------------------ loading
  async load() {
    const gltf = await new GLTFLoader().loadAsync(this.data.glb);
    gltf.scene.updateMatrixWorld(true);
    // tune every GLB material exactly as the arena does, keep a name table for "material" edits
    const seen = new Set<THREE.Material>();
    gltf.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) if (!seen.has(m)) { seen.add(m); tuneMaterial(m); this.materialsByName.set(m.name.replace(/__2sided$/, ""), m); } });
    // node name -> primitive meshes
    const prims = new Map<string, THREE.Mesh[]>();
    const nodeObj = new Map<string, THREE.Object3D>();
    gltf.scene.traverse((o) => {
      const name = o.userData?.name as string | undefined; if (name) nodeObj.set(name, o);
      if (!(o instanceof THREE.Mesh)) return;
      const nn = (o.userData?.name as string | undefined) ?? (o.parent?.userData?.name as string | undefined); if (!nn) return;
      const grp = o.parent && o.parent !== gltf.scene && o.parent.userData?.name === nn ? o.parent : null;
      const list = prims.get(nn) ?? []; if (grp) { if (!prims.has(nn)) prims.set(nn, grp.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)); } else { list.push(o); prims.set(nn, list); }
    });
    this.root = gltf.scene;
    (this as unknown as { _prims: Map<string, THREE.Mesh[]>; _nodes: Map<string, THREE.Object3D> })._prims = prims;
    (this as unknown as { _nodes: Map<string, THREE.Object3D> })._nodes = nodeObj;
    for (const c of this.data.components.filter((c) => c.m === this.data.micro && c.present)) this.build(c, false);
    this.computeFocus();
    this.setView("perspective");
    this.ev.onReady();
  }

  private build(c: WsComponent, context: boolean) {
    const prims = (this as unknown as { _prims: Map<string, THREE.Mesh[]> })._prims;
    const nodes = (this as unknown as { _nodes: Map<string, THREE.Object3D> })._nodes;
    const parts: Part[] = [];
    const addPart = (positions: number[], mat: THREE.Material) => {
      const geo = new THREE.BufferGeometry();
      const base = new Float32Array(positions);
      geo.setAttribute("position", new THREE.BufferAttribute(base.slice(), 3));
      geo.computeVertexNormals();
      let m = mat;
      if (context) { m = mat.clone(); m.transparent = true; m.opacity = 0.2; m.depthWrite = false; m.needsUpdate = true; }
      const mesh = new THREE.Mesh(geo, m); mesh.userData.id = c.id; mesh.renderOrder = context ? 3 : 0;
      parts.push({ mesh, base, baseMat: m });
    };
    if (c.seatNode) {
      const o = nodes.get(c.seatNode); if (!o) return;
      o.updateWorldMatrix(true, true);
      o.traverse((ch) => {
        if (!(ch instanceof THREE.Mesh)) return;
        const g = ch.geometry, pos = g.attributes.position, idx = g.index, out: number[] = [], v = new THREE.Vector3();
        const n = idx ? idx.count : pos.count;
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(ch.matrixWorld); out.push(v.x, v.y, v.z); }
        addPart(out, (Array.isArray(ch.material) ? ch.material[0] : ch.material) as THREE.Material);
      });
    } else {
      // blocks of the same primitive are merged into one part
      const byPrim = new Map<string, { mesh: THREE.Mesh; out: number[] }>();
      for (const b of c.blocks) {
        const pm = prims.get(b.node)?.[b.primitive]; if (!pm) continue;
        const key = `${b.node}#${b.primitive}`; const e = byPrim.get(key) ?? { mesh: pm, out: [] }; byPrim.set(key, e);
        const g = pm.geometry, pos = g.attributes.position, idx = g.index!, v = new THREE.Vector3();
        for (let i = b.block * 36; i < b.block * 36 + 36; i++) { v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(pm.matrixWorld); e.out.push(v.x, v.y, v.z); }
      }
      for (const { mesh, out } of byPrim.values()) addPart(out, (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material);
    }
    if (!parts.length) return;
    const group = new THREE.Group(); group.name = c.id; for (const p of parts) group.add(p.mesh);
    group.visible = !context || this.contextVisible.has(c.m);
    this.scene.add(group);
    const all = new Float32Array(parts.reduce((s, p) => s + p.base.length, 0)); let k = 0; for (const p of parts) { all.set(p.base, k); k += p.base.length; }
    const box = c.seatNode ? null : localBox(all, this.data.angleDeg);
    this.comps.set(c.id, { data: c, parts, group, box, state: emptyState(), context });
  }

  // ------------------------------------------------------------------ isolation / context / seats
  setContext(micro: number, on: boolean) {
    if (!this.data.context.includes(micro)) return;
    if (on) { this.contextVisible.add(micro); if (!this.contextBuilt.has(micro)) { this.contextBuilt.add(micro); for (const c of this.data.components.filter((c) => c.m === micro && c.present)) this.build(c, true); } } else this.contextVisible.delete(micro);
    for (const c of this.comps.values()) if (c.context && c.data.m === micro) c.group.visible = on;
    if (this.selectedId && !this.comps.get(this.selectedId)?.group.visible) this.select(null);
    this.invalidate();
  }
  setShowSeats(on: boolean) { this.showSeats = on; for (const c of this.comps.values()) if (c.data.type === "SE" && !c.context) c.group.visible = this.visibleNow(c); this.rebuildHighlight(); this.invalidate(); }
  private hiddenTypes = new Set<string>();
  setTypeVisibility(hidden: Set<string>) { this.hiddenTypes = hidden; for (const c of this.comps.values()) if (!c.context) c.group.visible = this.visibleNow(c); this.rebuildHighlight(); this.invalidate(); }
  private visibleNow(c: Comp) { const st = this.compare === "before" ? emptyState() : c.state; return !st.hidden && !this.hiddenTypes.has(c.data.type) && (c.data.type !== "SE" || this.showSeats); }

  // ------------------------------------------------------------------ selection / highlight (overlay only: the real materials are never touched)
  select(id: string | null) {
    this.selectedId = id; this.rebuildHighlight(); this.ev.onSelect(id); this.invalidate();
  }
  private rebuildHighlight() {
    this.highlight.clear();
    const c = this.selectedId ? this.comps.get(this.selectedId) : null; if (!c || !c.group.visible) return;
    for (const p of c.parts) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry, 20), new THREE.LineBasicMaterial({ color: c.context ? "#ffb347" : "#ffe14d", depthTest: false, transparent: true }));
      e.renderOrder = 20; this.highlight.add(e);
      const o = new THREE.Mesh(p.mesh.geometry, new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      o.renderOrder = 19; this.highlight.add(o);
    }
  }
  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const meshes: THREE.Object3D[] = []; for (const c of this.comps.values()) if (c.group.visible) meshes.push(...c.parts.map((p) => p.mesh));
    const hits = this.ray.intersectObjects(meshes, false).filter((h) => !this.clipPlane || this.clipPlane.distanceToPoint(h.point) >= 0);
    // prefer M-selected components over context ones when both are hit
    const first = hits.find((h) => !this.comps.get(h.object.userData.id)?.context) ?? hits[0];
    const id = first ? (first.object.userData.id as string) : null;
    this.select(id); if (id) this.ev.onPick?.(id);
  }

  // ------------------------------------------------------------------ edit preview
  getBox(id: string) { return this.comps.get(id)?.box ?? null; }
  setState(id: string, st: EditState) {
    const c = this.comps.get(id); if (!c) return;
    c.state = cloneState(st); this.applyComp(c); if (id === this.selectedId) this.rebuildHighlight(); this.updateGhost(c); this.invalidate();
  }
  getState(id: string) { return this.comps.get(id)?.state ?? emptyState(); }
  private applyComp(c: Comp) {
    const st = this.compare === "before" || c.context ? emptyState() : c.state;
    if (c.box && !c.context) {
      const all = new Float32Array(c.parts.reduce((s, p) => s + p.base.length, 0)); let k = 0; for (const p of c.parts) { all.set(p.base, k); k += p.base.length; }
      const out = isIdentity(st) || (!st.translate.some(Boolean) && !st.rotate.some(Boolean) && st.resize.du === null && st.resize.dt === null && st.resize.dy === null) ? all : transformWorldPoints(all, this.data.angleDeg, c.box, st);
      k = 0;
      for (const p of c.parts) { const a = p.mesh.geometry.attributes.position as THREE.BufferAttribute; (a.array as Float32Array).set(out.subarray(k, k + p.base.length)); a.needsUpdate = true; k += p.base.length; p.mesh.geometry.computeVertexNormals(); p.mesh.geometry.computeBoundingSphere(); p.mesh.geometry.computeBoundingBox(); }
    }
    for (const p of c.parts) p.mesh.material = c.context ? p.baseMat : this.materialFor(p.baseMat, st);
    if (!c.context) c.group.visible = !st.hidden && !this.hiddenTypes.has(c.data.type) && (c.data.type !== "SE" || this.showSeats);
  }
  private materialFor(base: THREE.Material, st: EditState): THREE.Material {
    if (!st.material && !Object.keys(st.appearance).length) return base;
    const key = `${base.uuid}|${st.material}|${JSON.stringify(st.appearance)}`;
    let m = this.derived.get(key); if (m) return m;
    const src = (st.material ? this.materialsByName.get(st.material) : null) ?? base;
    m = src.clone() as THREE.MeshStandardMaterial; const a = st.appearance;
    if (m instanceof THREE.MeshStandardMaterial) {
      if (a.color) m.color.set(a.color);
      if (a.emissive) m.emissive.set(a.emissive);
      if (a.emissiveIntensity !== undefined) m.emissiveIntensity = a.emissiveIntensity;
      if (a.roughness !== undefined) m.roughness = a.roughness;
      if (a.metalness !== undefined) m.metalness = a.metalness;
    }
    if (a.opacity !== undefined) { m.transparent = a.opacity < 1; m.opacity = a.opacity; m.depthWrite = a.opacity >= 1; }
    m.needsUpdate = true; this.derived.set(key, m); return m;
  }
  /** orange wireframe of the original position for edited components (compare "overlay") */
  private updateGhost(c: Comp) {
    c.ghost?.forEach((g) => { g.parent?.remove(g); g.geometry.dispose(); }); c.ghost = undefined;
    if (this.compare !== "overlay" || c.context || isIdentity(c.state)) return;
    c.ghost = c.parts.map((p) => { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(p.base.slice(), 3)); const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color: "#ff8a1f", depthTest: false, transparent: true, opacity: 0.9 })); l.renderOrder = 18; this.scene.add(l); return l; });
  }
  setCompare(mode: CompareMode) { this.compare = mode; for (const c of this.comps.values()) { this.applyComp(c); this.updateGhost(c); } this.rebuildHighlight(); this.invalidate(); }
  getCompare() { return this.compare; }

  // ------------------------------------------------------------------ camera
  private computeFocus() {
    this.focusBox.makeEmpty();
    for (const c of this.comps.values()) if (!c.context && c.data.type !== "SE") for (const p of c.parts) { p.mesh.geometry.computeBoundingBox(); this.focusBox.union(p.mesh.geometry.boundingBox!); }
    for (const c of this.comps.values()) if (!c.context && c.data.type === "SE") for (const p of c.parts) { p.mesh.geometry.computeBoundingBox(); this.focusBox.union(p.mesh.geometry.boundingBox!); }
  }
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
    this.camera.near = 0.05; this.camera.far = 300; this.camera.updateProjectionMatrix();
    this.controls.target.copy(ctr); this.controls.update(); this.invalidate();
  }
  frameSelection() {
    const c = this.selectedId ? this.comps.get(this.selectedId) : null; if (!c) return;
    const b = new THREE.Box3(); for (const p of c.parts) { p.mesh.geometry.computeBoundingBox(); b.union(p.mesh.geometry.boundingBox!); }
    const ctr = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()), r = Math.max(size.length() * 0.9, 1.4);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(ctr); this.camera.position.copy(ctr.clone().add(dir.multiplyScalar(r * 2.2))); this.controls.update(); this.invalidate();
  }
  /** Section view: hides everything with t > 0 (right half) and looks from the right, like the catalogue side images. */
  setSection(on: boolean) {
    if (on) { const n = this.f.toWorld(0, 1, 0); this.clipPlane = new THREE.Plane(new THREE.Vector3(-(n[0]), 0, -(n[2])).normalize(), 0.02); } else this.clipPlane = null;
    this.renderer.clippingPlanes = this.clipPlane ? [this.clipPlane] : []; this.invalidate();
  }

  // ------------------------------------------------------------------ misc
  invalidate() { this.dirty = true; }
  private resize() { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.invalidate(); }
  frameCount() { return this.frames; }
  screenshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL("image/png"); }
  componentIds(micro?: number) { return [...this.comps.values()].filter((c) => (micro === undefined || c.data.m === micro)).map((c) => c.data.id); }
  typeColor(t: string) { return TYPE_COLORS[t] ?? "#ffffff"; }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.controls.dispose();
    for (const c of this.comps.values()) for (const p of c.parts) p.mesh.geometry.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
  get rootObject() { return this.root; }
}
