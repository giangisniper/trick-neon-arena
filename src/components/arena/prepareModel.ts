import * as THREE from "three";
import type { SeatId } from "@/arena/seats";

/** GLB node names that identify a seat (same patterns as scripts/build-arena-variants.mjs). */
const SEAT_NODE = /^(T\d-[A-Z]{1,2}-B\d+-R\d+-S\d+|ROYAL-\d+)$/;

/** One drawable part (an InstancedMesh) of a seat; a seat has one entry per part (e.g. fabric + trim). */
export type SeatInstanceRef = { mesh: THREE.InstancedMesh; index: number };

/**
 * seat id <-> instance mapping. `mesh.userData.seatIds[i]` is the seat drawn by instance i of that
 * mesh, and `bySeat` is the inverse. Built once from the GLB node names at load time.
 */
export type SeatInstanceIndex = {
  meshes: THREE.InstancedMesh[];
  bySeat: Map<SeatId, SeatInstanceRef[]>;
};

const seatIdOf = (o: THREE.Object3D): SeatId | null => {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (SEAT_NODE.test(n.name)) return n.name;
  return null;
};

/**
 * Viewer-side adjustments for the exported GLB. The asset itself is never
 * modified; everything here happens on the in-memory scene after loading.
 */

/**
 * Meshes authored for the offline renderer. The rooftop GLB variant no longer
 * contains them (scripts/arena-variants.config.json); this guard only matters
 * if the original GLB is loaded directly.
 */
const HIDDEN_NODE = /^(Nebbia_Volume|Raggio_Faro_\d+)$/;
/**
 * "Spill_*" nodes are exact coincident duplicates of the neon tubes with 8x
 * the emissive strength (a fake light spill for Eevee/Cycles). Drawn in real
 * time they z-fight with the tubes, so the bloom pass replaces them.
 */
const SPILL_NODE = /^Spill_/;

type Tune = {
  color?: string;
  roughness?: number;
  metalness?: number;
  /** Multiplier applied to the exported emissive intensity. */
  emissive?: number;
  /** Self-illumination colour, used to keep key surfaces readable. */
  emissiveColor?: string;
  emissiveIntensity?: number;
  /** Lower bound for roughness (keeps specular peaks inside half-float range). */
  minRoughness?: number;
};

/**
 * Several materials were exported without a base colour (glTF default = pure
 * white) while still being metallic/rough, which renders as bright grey
 * plastic. These values are visual estimates matching the material names.
 * Keys are material names without the "__2sided" suffix added by the build
 * script for open geometry.
 */
const MATERIAL_TUNING: Record<string, Tune> = {
  Metal_Dark: { color: "#14161b", roughness: 0.45 },
  Metal_Mid: { color: "#3b3f4a", roughness: 0.4 },
  Metal_Panel: { color: "#23262e", roughness: 0.5 },
  Floor_Plate: { color: "#111318", roughness: 0.3 },
  Table_Rim: { color: "#2b2e36", roughness: 0.35 },
  Table_Lip: { color: "#8a8f9c", roughness: 0.3 },
  Hazard_Paint: { color: "#c79a0a", roughness: 0.6 },
  Royal_Leather: { color: "#3a0c1c", roughness: 0.45 },
  Seat_Fabric: { color: "#22183a", roughness: 0.8, emissive: 0.12 },
  /**
   * The gaming table must read as green from every preset. Cyan/magenta fill
   * lights and the exported teal sheen otherwise push the felt towards blue,
   * so: a saturated base colour, a faint green self-illumination (so no angle
   * goes black), matte, and no sheen (handled in tuneMaterial).
   */
  Felt_Green: {
    color: "#129a45",
    roughness: 0.92,
    metalness: 0,
    emissiveColor: "#0b5a26",
    emissiveIntensity: 0.4,
  },
  /** Glass: very low roughness + point lights overflows half-float buffers. */
  Glass_Shield: { minRoughness: 0.25 },
  /** Tunnel end light: exported at 7x emissive, blows out the whole tunnel view. */
  Light_White: { emissive: 0.45 },
};

const baseName = (name: string) => name.replace(/__2sided$/, "");

/**
 * Depth fighting fixes (found by scripts/audit-arena-geometry.mjs):
 *  - the cyan/pink/warm neon strips are modelled as faces EXACTLY coincident (<0.1 mm) with the
 *    structural face they decorate (e.g. T4_Neon_Tettoia_cyan on T4_Tettoia, *_Neon_Fronte on *_Sbalzo,
 *    *_Neon_Scale on *_Scale). Which one wins each pixel then depends on depth-buffer rounding, i.e. on the
 *    viewing angle. They are decals, so they are pulled slightly towards the camera.
 *  - the glass panels have faces coincident with their steel frames (Vetro_T2/T3/T4 vs *_Telaio); the opaque
 *    frame must win, so the glass is pushed slightly back.
 * Offsets are a few depth units (~mm at arena distances): no visible displacement, no geometry change.
 */
const DECAL_NEON = /^Neon_(Pink|Cyan|Warm)$/;
const PUSH_BACK = /^Glass_Shield$/;

export type PreparedModel = {
  root: THREE.Object3D;
  seats: SeatInstanceIndex;
  stats: { drawCalls: number; triangles: number; instanced: number; nodes: number };
  dispose: () => void;
};

function tuneMaterial(mat: THREE.Material) {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  const tune = MATERIAL_TUNING[baseName(mat.name)];
  if (tune) {
    if (tune.color) mat.color.set(tune.color);
    if (tune.roughness !== undefined) mat.roughness = tune.roughness;
    if (tune.metalness !== undefined) mat.metalness = tune.metalness;
    if (tune.minRoughness !== undefined) mat.roughness = Math.max(mat.roughness, tune.minRoughness);
    if (tune.emissive !== undefined) mat.emissiveIntensity *= tune.emissive;
    if (tune.emissiveColor) {
      mat.emissive.set(tune.emissiveColor);
      mat.emissiveIntensity = tune.emissiveIntensity ?? 1;
    }
  }
  if (mat instanceof THREE.MeshPhysicalMaterial) {
    // KHR_materials_anisotropy needs tangents/UVs; the meshes have neither, so
    // the shader divides by zero and emits NaN. Fall back to isotropic shading.
    if (mat.anisotropy > 0) mat.anisotropy = 0;
    // The felt's exported teal sheen tints the green table blue-ish.
    if (baseName(mat.name) === "Felt_Green") mat.sheen = 0;
  }
  // Culling follows the glTF: the build script made closed meshes one-sided and
  // gave open geometry (table felt, rim, neon strips, seat trim) its own
  // double-sided material. Do NOT force sides here.
  if (mat.transparent) mat.depthWrite = false;
  const base = baseName(mat.name);
  if (DECAL_NEON.test(base)) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -4;
  } else if (PUSH_BACK.test(base)) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 2;
    mat.polygonOffsetUnits = 4;
  }
  mat.needsUpdate = true;
}

/**
 * Collapses many meshes that share one geometry + material into a single
 * InstancedMesh (the hall has ~790 identical seats = ~1600 draw calls).
 */
function instanceRepeatedMeshes(root: THREE.Object3D, seats: SeatInstanceIndex, minCount = 8): number {
  root.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    if (Array.isArray(o.material)) return;
    const key = `${o.geometry.uuid}|${o.material.uuid}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(o);
  });

  let created = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < minCount) continue;
    const first = meshes[0];
    const inst = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);
    inst.name = `${first.name || "instanced"}_x${meshes.length}`;
    meshes.forEach((m, i) => inst.setMatrixAt(i, m.matrixWorld));
    // Seat bookkeeping: instance i -> seat id (resolved from the node hierarchy BEFORE removal).
    const ids = meshes.map(seatIdOf);
    if (ids.every((id): id is SeatId => id !== null)) {
      inst.userData.seatIds = ids;
      // Allocate the per-instance colour buffer now (all white = unchanged look). Otherwise the first
      // selection/filter adds it later, which forces the seat shaders to recompile in the middle of a camera flight.
      const white = new THREE.Color(1, 1, 1);
      for (let i = 0; i < ids.length; i++) inst.setColorAt(i, white);
      seats.meshes.push(inst);
      ids.forEach((id, i) => {
        const list = seats.bySeat.get(id) ?? [];
        list.push({ mesh: inst, index: i });
        seats.bySeat.set(id, list);
      });
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.matrixAutoUpdate = false;
    root.add(inst);
    meshes.forEach((m) => m.removeFromParent());
    created++;
  }
  // Drop the now-empty wrapper groups left behind by the removed meshes.
  const empty: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.type === "Group" && o.children.length === 0) empty.push(o);
  });
  empty.forEach((o) => o.removeFromParent());
  return created;
}

export function prepareModel(gltfScene: THREE.Group): PreparedModel {
  const root = gltfScene;

  const hide: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (HIDDEN_NODE.test(o.name) || SPILL_NODE.test(o.name)) hide.push(o);
  });
  hide.forEach((o) => o.removeFromParent());

  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!seen.has(m)) {
        seen.add(m);
        tuneMaterial(m);
      }
    });
  });

  const seats: SeatInstanceIndex = { meshes: [], bySeat: new Map() };
  const instanced = instanceRepeatedMeshes(root, seats);

  // Static scene: freeze matrices and compute stats.
  let drawCalls = 0;
  let triangles = 0;
  let nodes = 0;
  root.traverse((o) => {
    nodes++;
    o.matrixAutoUpdate = false;
    if (o instanceof THREE.Mesh) {
      drawCalls++;
      const g = o.geometry;
      const count = g.index ? g.index.count : g.attributes.position.count;
      triangles += (count / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1);
    }
  });
  root.updateMatrixWorld(true);

  return {
    root,
    seats,
    stats: { drawCalls, triangles: Math.round(triangles), instanced, nodes },
    dispose: () => {
      const geos = new Set<THREE.BufferGeometry>();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          geos.add(o.geometry);
          if (o instanceof THREE.InstancedMesh) o.dispose();
        }
      });
      geos.forEach((g) => g.dispose());
      seen.forEach((m) => m.dispose());
    },
  };
}
