"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CAMERA_PRESETS, DEFAULT_PRESET } from "@/arena/presets";
import { clampToBounds, flightPose, type Flight } from "./cameraRig";
import { installHdrClamp } from "./hdr";
import type { SeatInstanceIndex } from "./prepareModel";
import type { SeatId } from "@/arena/seats";

installHdrClamp();

/** A camera flight: to a named preset, or to focus one seat. */
export type FlyRequest = { presetId?: string; seatId?: SeatId; nonce: number };

type Props = {
  model: THREE.Object3D;
  bloom: boolean;
  /** Reduced-cost settings for phones/tablets. */
  lowPower: boolean;
  fly: FlyRequest;
  /** Slow idle orbit until the visitor first touches the scene. */
  idleOrbit: boolean;
  /**
   * true: the mouse wheel always zooms (full-page viewer).
   * false: the wheel zooms only after the visitor has clicked/touched the view,
   * so scrolling the page past an embedded viewer never gets trapped.
   */
  captureWheel: boolean;
  seats: SeatInstanceIndex;
  selectedSeatId: SeatId | null;
  /** Seats passing the active filters (others are dimmed); null = no filter. */
  matchIds: ReadonlySet<SeatId> | null;
  /** A click/tap resolved to a seat id, or null if it hit anything else. */
  onSeatPick: (id: SeatId | null) => void;
  /** Called once, after the first frame was actually rendered. */
  onFirstFrame: () => void;
  /** Reports whether the final canvas output is entirely black (checked a few frames after start / mode change). */
  onProbe: (black: boolean) => void;
  debug: boolean;
};

/**
 * Last-resort guard against NaN/Inf in the HDR buffer (the shader chunk clamp in
 * hdr.ts is the primary fix). Uses comparisons rather than isnan/isinf, which
 * some GPU compilers fold away.
 */
const SANITIZE_SHADER = {
  name: "SanitizeShader",
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      bool ok = (c.r < 64.0) && (c.g < 64.0) && (c.b < 64.0);
      c = ok ? max(c, vec3(0.0)) : vec3(0.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Neon-coloured fill lights. The GLB contains no light sources of its own. */
const LIGHTS: { color: string; intensity: number; position: [number, number, number]; distance: number }[] = [
  { color: "#ff2fb8", intensity: 90, position: [-9, 5, 6], distance: 40 },
  { color: "#12c8ff", intensity: 90, position: [9, 5, 6], distance: 40 },
  { color: "#ff9a47", intensity: 40, position: [0, 6, -12], distance: 24 },
  { color: "#ffffff", intensity: 60, position: [0, 13, 0], distance: 40 },
];

/** Neutral key light over the gaming table so the felt reads as green. */
const TABLE_LIGHT = { color: "#effff2", intensity: 9, position: [0, 3.6, 0] as [number, number, number], distance: 9 };

function Lights({ lowPower }: { lowPower: boolean }) {
  const lights = lowPower ? LIGHTS.slice(0, 3) : LIGHTS;
  return (
    <>
      {/* Open sky above the rooftop: cool zenith, dark floor bounce. */}
      <hemisphereLight args={["#6f66c8", "#10101c", 0.55]} />
      {lights.map((l, i) => (
        <pointLight key={i} color={l.color} intensity={l.intensity} position={l.position} distance={l.distance} decay={1.6} />
      ))}
      <pointLight
        color={TABLE_LIGHT.color}
        intensity={TABLE_LIGHT.intensity}
        position={TABLE_LIGHT.position}
        distance={TABLE_LIGHT.distance}
        decay={2}
      />
    </>
  );
}

/** Night sky for the open rooftop: a vertex-coloured dome plus a few stars. No textures. */
function Sky() {
  const { dome, stars } = useMemo(() => {
    const geo = new THREE.SphereGeometry(120, 32, 16);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const zenith = new THREE.Color("#02030b");
    const mid = new THREE.Color("#120a2e");
    const haze = new THREE.Color("#3a1458");
    const glow = new THREE.Color("#7a1e78");
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / 120; // -1..1
      if (h < 0) c.copy(haze).multiplyScalar(0.25);
      else if (h < 0.12) c.copy(glow).lerp(haze, h / 0.12);
      else if (h < 0.5) c.copy(haze).lerp(mid, (h - 0.12) / 0.38);
      else c.copy(mid).lerp(zenith, (h - 0.5) / 0.5);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    const dome = new THREE.Mesh(geo, mat);
    dome.renderOrder = -10;
    dome.frustumCulled = false;

    // Deterministic star field (no Math.random: stable between renders).
    const n = 420;
    const sp = new Float32Array(n * 3);
    let seed = 1337;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < n; i++) {
      const u = rnd();
      const phi = rnd() * Math.PI * 2;
      const y = 0.18 + u * 0.8;
      const r = Math.sqrt(1 - y * y);
      sp.set([Math.cos(phi) * r * 110, y * 110, Math.sin(phi) * r * 110], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    const sm = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: "#cfd4ff", fog: false, transparent: true, opacity: 0.55, depthWrite: false });
    const stars = new THREE.Points(sg, sm);
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    return { dome, stars };
  }, []);

  useEffect(
    () => () => {
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
    },
    [dome, stars],
  );

  return (
    <>
      <primitive object={dome} />
      <primitive object={stars} />
    </>
  );
}

/** Selection marker: a floor ring and a soft light column. One shared object, repositioned on selection. */
function SeatMarker({ groupRef, royal }: { groupRef: React.RefObject<THREE.Group | null>; royal: boolean }) {
  const color = royal ? "#f5b942" : "#19d3ff";
  return (
    <group ref={groupRef} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} renderOrder={5}>
        <ringGeometry args={[0.5, 0.64, 48]} />
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh position={[0, 1.2, 0]} renderOrder={5}>
        <cylinderGeometry args={[0.5, 0.5, 2.4, 24, 1, true]} />
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.16} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

type ArenaDebug = {
  setView: (p: number[], t: number[]) => void;
  pose: (from: string, to: string, t: number) => void;
  setSide: (mode: "front" | "double") => void;
  hide: (re: string) => void;
  info: () => { calls: number; triangles: number; geometries: number; textures: number; programs: number };
  loseContext: () => void;
  restoreContext: () => void;
  state: () => { pos: number[]; target: number[]; bloom: boolean };
  forceBlack: (v: boolean) => void;
  setBloomKnee: (v: number) => void;
  /** Per-frame application-side render time (ms) + shader program count; used to attribute transition hitches. */
  /** Debug only: disable the camera safe-volume clamp (architectural review renders). */
  freeCam: (on: boolean) => void;
  /** Number of frames rendered so far (lets test harnesses wait for fresh frames). */
  frames: () => number;
  /** Diagnostic glass render variants (debug only). */
  glassVariant: (name: string) => string;
  frameLog: { start: () => void; stop: () => { t: number; cpu: number; programs: number }[] };
  seatsInfo: () => {
    meshes: { name: string; count: number; material: string }[];
    seatCount: number;
    royalIds: string[];
    parts: Record<string, number>;
  };
  seatPos: (id: string) => number[] | null;
  seatScreen: (id: string) => { x: number; y: number; visible: boolean } | null;
};

/**
 * Reads a grid of pixels from the default framebuffer right after rendering
 * (valid until the browser composites the frame). All-zero means the GPU path
 * produced nothing, which no real arena view does (sky and fog are never 0).
 */
function canvasIsBlack(gl: THREE.WebGLRenderer): boolean {
  const ctx = gl.getContext();
  gl.setRenderTarget(null);
  const size = gl.getDrawingBufferSize(new THREE.Vector2());
  const px = new Uint8Array(4);
  for (let i = 1; i <= 5; i++) {
    for (let j = 1; j <= 5; j++) {
      ctx.readPixels(Math.floor((size.x * i) / 6), Math.floor((size.y * j) / 6), 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
      if (px[0] + px[1] + px[2] > 0) return false;
    }
  }
  return true;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();

/** World position of a seat, read from its first instance matrix (the source of truth for rendering). */
function seatWorldPosition(seats: SeatInstanceIndex, id: SeatId, out = new THREE.Vector3()): THREE.Vector3 | null {
  const ref = seats.bySeat.get(id)?.[0];
  if (!ref) return null;
  ref.mesh.getMatrixAt(ref.index, _m);
  return out.setFromMatrixPosition(_m);
}

/** Camera pose that looks at a seat from slightly above, from the side of the table. */
function seatFocusPose(p: THREE.Vector3): { pos: [number, number, number]; target: [number, number, number] } {
  const len = Math.hypot(p.x, p.z);
  const ix = len > 0.5 ? -p.x / len : 0;
  const iz = len > 0.5 ? -p.z / len : 1;
  return { pos: [p.x + ix * 3.4, p.y + 2.3, p.z + iz * 3.4], target: [p.x, p.y + 0.45, p.z] };
}

/** Writes per-instance colours: selected seat bright, non-matching seats dim, others untouched (white). */
function applySeatColors(seats: SeatInstanceIndex, matchIds: ReadonlySet<SeatId> | null, selectedId: SeatId | null) {
  const c = new THREE.Color();
  for (const mesh of seats.meshes) {
    const ids = mesh.userData.seatIds as SeatId[];
    if (!mesh.instanceColor && !matchIds && !selectedId) continue; // nothing to show: don't allocate the colour buffer
    for (let i = 0; i < ids.length; i++) {
      const v = ids[i] === selectedId ? SEAT_HIGHLIGHT : matchIds && !matchIds.has(ids[i]) ? SEAT_DIM : 1;
      mesh.setColorAt(i, c.setScalar(v));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

/** 0.08 per 60 fps frame (the previous per-frame value), now applied per second of wall-clock time. */
const DAMPING_PER_60FPS_FRAME = 0.08;
/** Camera speed (px/frame at 1080p, 58° fov) below which the glide is cut. */
const SETTLE_PX = 0.25;
const PX_PER_RAD_1080P = 1080 / ((58 * Math.PI) / 180);
const SEAT_HIGHLIGHT = 2.6;
const SEAT_DIM = 0.16;

export default function ArenaScene({ model, bloom, lowPower, fly, idleOrbit, captureWheel, seats, selectedSeatId, matchIds, onSeatPick, onFirstFrame, onProbe, debug }: Props) {
  const { gl, scene, camera, size } = useThree();
  // Effects mutate three.js objects owned by R3F's store; read them through
  // get() so the mutation isn't attributed to values returned from a hook.
  const get = useThree((s) => s.get);
  const controlsRef = useRef<OrbitControls | null>(null);
  const flight = useRef<Flight | null>(null);
  const idle = useRef(idleOrbit);
  const presetRef = useRef(DEFAULT_PRESET.id);
  const bloomRef = useRef(bloom);
  const captureWheelRef = useRef(captureWheel);
  const frames = useRef(0);
  const probe = useRef({ mode: bloom, n: 0, done: false });
  const forceBlack = useRef(false);
  const callbacks = useRef({ onFirstFrame, onProbe, onSeatPick });
  const boundsOff = useRef(false); // debug only: lets review renders go below the stands
  const frameLogRef = useRef<{ t: number; cpu: number; programs: number }[] | null>(null);
  const markerRef = useRef<THREE.Group>(null);
  const markerBase = useRef<THREE.Vector3 | null>(null);
  const settle = useRef({ interacting: false, killed: false, prevPos: new THREE.Vector3(), prevTarget: new THREE.Vector3(), has: false });

  const aspect = size.width / Math.max(size.height, 1);
  const aspectRef = useRef(aspect);
  // Mirror props into refs for the frame loop / debug hooks (no re-subscription needed).
  useEffect(() => {
    bloomRef.current = bloom;
    aspectRef.current = aspect;
    captureWheelRef.current = captureWheel;
    callbacks.current = { onFirstFrame, onProbe, onSeatPick };
  });

  // --- scene globals: background, fog, image based lighting -----------------
  useEffect(() => {
    const { scene, gl } = get();
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevEnv = scene.environment;
    scene.background = new THREE.Color("#02030b");
    scene.fog = new THREE.FogExp2("#0a0716", 0.009);
    const pmrem = new THREE.PMREMGenerator(gl);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.12;
    return () => {
      scene.background = prevBg;
      scene.fog = prevFog;
      scene.environment = prevEnv;
      envRT.dispose();
      pmrem.dispose();
    };
  }, [get]);

  // --- camera controls -------------------------------------------------------
  useEffect(() => {
    const { camera, gl } = get();
    const cam = camera as THREE.PerspectiveCamera;
    cam.near = 0.1;
    cam.far = 140;
    cam.updateProjectionMatrix();
    const start = DEFAULT_PRESET;
    cam.position.set(...start.position(aspectRef.current));

    const controls = new OrbitControls(cam, gl.domElement);
    controls.target.set(...start.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.8;
    controls.maxDistance = 45;
    // Looking up from the floor is fine; the position clamp keeps the camera above y = minY.
    controls.maxPolarAngle = Math.PI * 0.92;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 0.9;
    controls.rotateSpeed = 0.6;
    controls.panSpeed = 0.8;
    controls.autoRotateSpeed = 0.5;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.update();
    // A manual gesture cancels idle orbit and any camera flight in progress.
    const onStart = () => {
      settle.current.interacting = true;
      settle.current.killed = false;
      flight.current = null;
      idle.current = false;
      controls.autoRotate = false;
    };
    const onEnd = () => {
      settle.current.interacting = false;
    };
    controls.addEventListener("start", onStart);
    controls.addEventListener("end", onEnd);
    // Wheel/pinch zoom engagement for embedded viewers (see Props.captureWheel).
    const el = gl.domElement;
    controls.enableZoom = captureWheelRef.current;
    const engage = () => {
      controls.enableZoom = true;
    };
    const release = (e: PointerEvent) => {
      if (e.pointerType === "mouse") controls.enableZoom = captureWheelRef.current;
    };
    el.addEventListener("pointerdown", engage);
    el.addEventListener("pointerleave", release);
    controlsRef.current = controls;
    return () => {
      el.removeEventListener("pointerdown", engage);
      el.removeEventListener("pointerleave", release);
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [get]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.enableZoom = captureWheel;
  }, [captureWheel]);

  // Idle orbit (skipped for reduced-motion users).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    idle.current = idleOrbit && !reduce;
    if (controlsRef.current) controlsRef.current.autoRotate = idle.current && !flight.current;
  }, [idleOrbit]);

  // Preset flights.
  useEffect(() => {
    if (fly.nonce === 0) return;
    const controls = controlsRef.current;
    if (!controls) return;
    let to: { pos: [number, number, number]; target: [number, number, number] } | null = null;
    if (fly.seatId) {
      const p = seatWorldPosition(seats, fly.seatId);
      if (p) {
        to = seatFocusPose(p);
        presetRef.current = "seat";
      }
    } else {
      const preset = CAMERA_PRESETS.find((p) => p.id === fly.presetId);
      if (preset) {
        to = { pos: preset.position(aspectRef.current), target: preset.target };
        presetRef.current = preset.id;
      }
    }
    if (!to) return;
    const { camera } = get();
    idle.current = false;
    controls.autoRotate = false;
    flight.current = {
      from: { pos: camera.position.toArray() as [number, number, number], target: controls.target.toArray() as [number, number, number] },
      to,
      duration: 1.7,
      elapsed: 0,
    };
  }, [fly, get, seats]);

  // Keep the overview framed correctly when the viewport changes shape (until the visitor takes over).
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || flight.current || presetRef.current !== DEFAULT_PRESET.id || !idle.current) return;
    const { camera } = get();
    camera.position.set(...DEFAULT_PRESET.position(aspect));
    controls.update();
  }, [aspect, get]);

  // --- seat visuals: dim non-matching seats, brighten the selected one (instance colours, no extra draws)
  useEffect(() => {
    applySeatColors(seats, matchIds, selectedSeatId);
  }, [seats, matchIds, selectedSeatId]);

  // Marker position follows the selection.
  useEffect(() => {
    markerBase.current = selectedSeatId ? seatWorldPosition(seats, selectedSeatId) : null;
    if (markerRef.current) markerRef.current.visible = !!markerBase.current;
    if (markerBase.current && markerRef.current) markerRef.current.position.copy(markerBase.current);
  }, [seats, selectedSeatId]);

  // Picking: a short, still tap/click raycasts once against the arena; drags (orbit/pan) never pick.
  useEffect(() => {
    const { gl } = get();
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    let multi = false;
    const pointers = new Set<number>();
    const onDown = (e: PointerEvent) => {
      pointers.add(e.pointerId);
      if (pointers.size > 1) multi = true;
      else down = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      const d = down;
      if (pointers.size === 0) {
        const wasMulti = multi;
        multi = false;
        if (d && !wasMulti && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7 && performance.now() - d.t < 600) {
          const r = el.getBoundingClientRect();
          ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          const { camera } = get();
          ray.setFromCamera(ndc, camera);
          // Skip see-through glass so seats behind the safety shields stay selectable.
          const hit = ray
            .intersectObjects(model.children, true)
            .find((h) => !(h.object as THREE.Mesh).material || !((h.object as THREE.Mesh).material as THREE.Material).transparent);
          const ids = hit?.object.userData.seatIds as SeatId[] | undefined;
          callbacks.current.onSeatPick(hit && ids && hit.instanceId !== undefined ? (ids[hit.instanceId] ?? null) : null);
        }
        down = null;
      }
    };
    const onCancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (!pointers.size) {
        down = null;
        multi = false;
      }
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
    };
  }, [get, model]);

  // --- post processing -------------------------------------------------------
  const composer = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(size.width, size.height, {
      type: THREE.HalfFloatType,
      samples: debug ? Number(new URLSearchParams(window.location.search).get("samples") ?? (lowPower ? 2 : 4)) : lowPower ? 2 : 4,
    });
    const c = new EffectComposer(gl, rt);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new ShaderPass(SANITIZE_SHADER));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), lowPower ? 0.7 : 0.9, 0.55, 0.9));
    c.addPass(new OutputPass());
    return c;
    // size is applied separately below so the composer isn't rebuilt on resize
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, lowPower]);

  useEffect(() => {
    composer.setPixelRatio(gl.getPixelRatio());
    composer.setSize(size.width, size.height);
  }, [composer, gl, size]);

  useEffect(() => () => composer.dispose(), [composer]);

  // Shader warm-up: the selection marker is hidden until first use, so three.js would only compile its
  // programs (and the render-target variants of everything) mid-flight on first selection. Compile now.
  useEffect(() => {
    const { gl, scene, camera } = get();
    const marker = markerRef.current;
    if (!marker) return;
    const wasVisible = marker.visible;
    marker.visible = true;
    const prevRT = gl.getRenderTarget();
    try {
      gl.compile(scene, camera); // default framebuffer variant (glow off)
      gl.setRenderTarget(composer.renderTarget1);
      gl.compile(scene, camera); // render-target variant (glow on)
    } finally {
      gl.setRenderTarget(prevRT);
      marker.visible = wasVisible;
    }
  }, [get, composer]);

  // --- debug / test hook (only with ?debug) ----------------------------------
  useEffect(() => {
    if (!debug) return;
    const w = window as unknown as { __arena?: ArenaDebug };
    const loseExt = get().gl.getContext().getExtension("WEBGL_lose_context");
    w.__arena = {
      setView: (p, t) => {
        const { camera } = get();
        flight.current = null;
        idle.current = false;
        if (controlsRef.current) controlsRef.current.autoRotate = false;
        camera.position.set(p[0], p[1], p[2]);
        controlsRef.current?.target.set(t[0], t[1], t[2]);
        controlsRef.current?.update();
      },
      pose: (from, to, t) => {
        const a = CAMERA_PRESETS.find((p) => p.id === from)!;
        const b = CAMERA_PRESETS.find((p) => p.id === to)!;
        const asp = aspectRef.current;
        const { pos, target } = flightPose(
          { from: { pos: a.position(asp), target: a.target }, to: { pos: b.position(asp), target: b.target } },
          t,
        );
        const { camera } = get();
        flight.current = null;
        idle.current = false;
        camera.position.set(...pos);
        controlsRef.current?.target.set(...target);
        controlsRef.current?.update();
      },
      setSide: (mode) => {
        model.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          const m = (o as THREE.Mesh).material as THREE.Material;
          if (mode === "double") {
            m.userData.__side ??= m.side;
            m.side = THREE.DoubleSide;
          } else if (m.userData.__side !== undefined) m.side = m.userData.__side;
          m.needsUpdate = true;
        });
      },
      hide: (re) => {
        const r = new RegExp(re);
        model.traverse((o) => {
          if (r.test(o.name)) o.visible = false;
        });
      },
      info: () => {
        const { gl, scene, camera } = get();
        gl.info.reset();
        gl.render(scene, camera);
        const i = gl.info;
        return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0 };
      },
      // getExtension() returns null on a lost context, so grab it up front.
      loseContext: () => loseExt?.loseContext(),
      restoreContext: () => loseExt?.restoreContext(),
      seatsInfo: () => {
        const parts: Record<string, number> = {};
        seats.bySeat.forEach((refs) => {
          parts[String(refs.length)] = (parts[String(refs.length)] ?? 0) + 1;
        });
        return {
          meshes: seats.meshes.map((m) => ({ name: m.name, count: m.count, material: (m.material as THREE.Material).name })),
          seatCount: seats.bySeat.size,
          royalIds: [...seats.bySeat.keys()].filter((k) => k.startsWith("ROYAL")).sort(),
          parts,
        };
      },
      seatPos: (id) => seatWorldPosition(seats, id)?.toArray() ?? null,
      seatScreen: (id) => {
        const p = seatWorldPosition(seats, id);
        if (!p) return null;
        const { camera, gl } = get();
        _p.copy(p).add(new THREE.Vector3(0, 0.45, 0)).project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((_p.x + 1) / 2) * r.width, y: r.top + ((1 - _p.y) / 2) * r.height, visible: _p.z < 1 && Math.abs(_p.x) < 1 && Math.abs(_p.y) < 1 };
      },
      forceBlack: (v) => {
        forceBlack.current = v;
      },
      frames: () => frames.current,
      freeCam: (on) => {
        boundsOff.current = on;
      },
      glassVariant: (name) => {
        const glassMeshes: THREE.Mesh[] = [];
        model.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && /^Glass_Shield/.test((m.material as THREE.Material).name)) glassMeshes.push(m);
        });
        const mats = new Set(glassMeshes.map((m) => m.material as THREE.MeshStandardMaterial));
        if (name === "hidden") glassMeshes.forEach((m) => (m.visible = false));
        if (name === "depthwrite") mats.forEach((m) => { m.depthWrite = true; m.needsUpdate = true; });
        if (name === "front") mats.forEach((m) => { m.side = THREE.FrontSide; m.needsUpdate = true; });
        if (name === "frontalpha") {
          // single layer with the opacity of the two stacked layers it replaces: 1-(1-a)^2
          mats.forEach((m) => { m.side = THREE.FrontSide; m.opacity = 1 - (1 - m.opacity) ** 2; m.needsUpdate = true; });
        }
        if (name === "nooffset") mats.forEach((m) => { m.polygonOffset = false; m.needsUpdate = true; });
        if (name === "unembed") {
          // revert the build-time fix: move the top 20 mm of the T2/T3/T4 panels back to the (coplanar) rail underside
          glassMeshes.filter((m) => /^Vetro_T\d$/.test(m.name)).forEach((m) => {
            const pos = m.geometry.attributes.position;
            let hi = -Infinity;
            for (let i = 0; i < pos.count; i++) hi = Math.max(hi, pos.getY(i));
            for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - hi) < 1e-4) pos.setY(i, hi - 0.02);
            pos.needsUpdate = true;
          });
        }
        return `${name}: ${glassMeshes.length} glass meshes`;
      },
      frameLog: {
        start: () => {
          frameLogRef.current = [];
        },
        stop: () => {
          const out = frameLogRef.current ?? [];
          frameLogRef.current = null;
          return out;
        },
      },
      setBloomKnee: (v) => {
        const pass = composer.passes.find((x) => x instanceof UnrealBloomPass) as UnrealBloomPass | undefined;
        if (pass) pass.materialHighPassFilter.uniforms.smoothWidth.value = v;
      },
      state: () => {
        const { camera } = get();
        return { pos: camera.position.toArray(), target: controlsRef.current?.target.toArray() ?? [], bloom: bloomRef.current };
      },
    };
    // On-device A/B without a rebuild: ?debug&glassvariant=hidden|depthwrite|front|frontalpha|unembed
    const gv = new URLSearchParams(window.location.search).get("glassvariant");
    if (gv) w.__arena.glassVariant(gv);
    return () => {
      delete w.__arena;
    };
  }, [debug, get, model, seats, composer]);

  // --- frame loop ------------------------------------------------------------
  useFrame((_, delta) => {
    const controls = controlsRef.current;
    const f = flight.current;
    if (controls && f) {
      f.elapsed += Math.min(delta, 0.05);
      const t = Math.min(f.elapsed / f.duration, 1);
      const { pos, target } = flightPose(f, t);
      camera.position.set(...pos);
      controls.target.set(...target);
      if (t >= 1) flight.current = null;
    }
    if (controls) {
      controls.autoRotate = idle.current && !flight.current;
      // OrbitControls damping is applied per FRAME, so the glide after letting go lasts longer on slow/busy
      // devices and never reaches exactly zero (a permanent sub-pixel creep that makes thin neon lines crawl).
      // Make it wall-clock based (same feel as 60 fps everywhere)...
      controls.dampingFactor = 1 - Math.pow(1 - DAMPING_PER_60FPS_FRAME, Math.min(delta, 0.1) * 60);
      controls.update();
      // Clamp after update (not followed by a 2nd update: that would re-apply damping and escape the bounds).
      if (!boundsOff.current && clampToBounds(camera.position, controls.target)) camera.lookAt(controls.target);
      // ...and once the remaining glide is imperceptible, drop the residual instead of creeping forever.
      const st = settle.current;
      if (st.has && !st.interacting && !st.killed && !flight.current && !idle.current) {
        const dist = Math.max(camera.position.distanceTo(controls.target), 0.5);
        const px = ((camera.position.distanceTo(st.prevPos) + controls.target.distanceTo(st.prevTarget)) / dist) * PX_PER_RAD_1080P;
        if (px < SETTLE_PX) {
          controls.enableDamping = false;
          controls.update(); // applies the leftover delta once and resets it
          controls.enableDamping = true;
          st.killed = true;
        }
      }
      st.prevPos.copy(camera.position);
      st.prevTarget.copy(controls.target);
      st.has = true;
    }
    const mk = markerRef.current;
    if (mk?.visible) {
      const t = performance.now() / 1000;
      mk.scale.setScalar(1 + Math.sin(t * 3.2) * 0.06);
      mk.children[1].scale.y = 1 + Math.sin(t * 2.1) * 0.08;
    }
    const t0 = frameLogRef.current ? performance.now() : 0;
    if (bloomRef.current) composer.render(delta);
    else gl.render(scene, camera);
    if (frameLogRef.current) frameLogRef.current.push({ t: t0, cpu: performance.now() - t0, programs: gl.info.programs?.length ?? 0 });

    frames.current++;
    if (frames.current === 1) callbacks.current.onFirstFrame();
    const p = probe.current;
    if (p.mode !== bloomRef.current) probe.current = { mode: bloomRef.current, n: 0, done: false };
    else if (!p.done && ++p.n === 5) {
      p.done = true;
      callbacks.current.onProbe(forceBlack.current || canvasIsBlack(gl));
    }
  }, 1);

  return (
    <>
      <Sky />
      <Lights lowPower={lowPower} />
      <primitive object={model} />
      <SeatMarker groupRef={markerRef} royal={!!selectedSeatId?.startsWith("ROYAL")} />
    </>
  );
}
