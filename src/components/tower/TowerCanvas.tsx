"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ACCENT_HEX, TOWER_FLOORS, TOWER_ROOFTOP, type TowerFloor } from "@/config/tower";

/**
 * Lightweight procedural prototype of the Neon Tower. It is NOT the final
 * tower design: simple octagonal stacked floors, an open rooftop crown for the
 * arena and a low skyline for scale. One canvas, rendered on demand only
 * (no continuous loop), with rotation limited to a horizontal arc.
 */

const FLOOR_H = 1;
const GAP = 0.07;
const BASE_R = 2.3;
const TAPER = 0.05;
const TOP_Y = TOWER_FLOORS.length * FLOOR_H;

const octa = (r: number) => r / Math.cos(Math.PI / 8);

function floorRadius(i: number) {
  return BASE_R - i * TAPER;
}

type SceneProps = {
  selectedId: string | null;
  onSelect: (id: string) => void;
  labelRef: React.RefObject<HTMLDivElement | null>;
};

function Windows({ floors }: { floors: TowerFloor[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    let n = 0;
    floors.forEach((f, i) => {
      const r = floorRadius(i);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const rr = r - TAPER * 0.5 + 0.015; // facet apothem at mid-height
        d.position.set(Math.sin(a) * rr, i * FLOOR_H + FLOOR_H * 0.48, Math.cos(a) * rr);
        d.rotation.set(0, a, 0);
        d.scale.set(0.62, 0.38, 0.02);
        d.updateMatrix();
        mesh.setMatrixAt(n, d.matrix);
        c.set(ACCENT_HEX[f.accent]).multiplyScalar(0.55 + ((k * 7 + i * 3) % 5) * 0.12);
        mesh.setColorAt(n, c);
        n++;
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [floors]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, floors.length * 8]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Skyline() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 110;
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const palette = ["#1b1440", "#102a4a", "#2a1146", "#0d2f3a"];
    for (let i = 0; i < count; i++) {
      // Scatter behind and beside the tower (away from the default camera) so the
      // skyline frames the tower instead of blocking it.
      const a = rnd() * Math.PI * 1.25 - Math.PI * 0.12;
      const r = 8 + rnd() * 16;
      const h = 0.4 + Math.pow(rnd(), 2) * 3.0;
      const w = 0.5 + rnd() * 1.0;
      d.position.set(Math.cos(a) * r, h / 2 - 0.6, -Math.abs(Math.sin(a)) * r * 0.95 + 1.5);
      d.scale.set(w, h, w);
      d.rotation.y = rnd() * Math.PI;
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      c.set(palette[i % palette.length]).multiplyScalar(0.7 + rnd() * 0.8);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}

function Crown({ selected, onSelect }: { selected: boolean; onSelect: () => void }) {
  const gold = ACCENT_HEX.gold;
  return (
    <group position={[0, TOP_Y, 0]}>
      {/* flared bowl */}
      <mesh
        position={[0, 0.3, 0]}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <cylinderGeometry args={[octa(2.9), octa(1.75), 0.6, 8, 1]} />
        <meshStandardMaterial color="#1a1636" metalness={0.5} roughness={0.5} emissive={selected ? gold : "#2b1450"} emissiveIntensity={selected ? 0.22 : 0.5} />
      </mesh>
      {/* gold rim: a flat ring so the open-air arena floor stays visible */}
      <mesh position={[0, 0.64, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 8]}>
        <ringGeometry args={[2.62, 2.95, 8]} />
        <meshBasicMaterial color={gold} toneMapped={false} />
      </mesh>
      {/* the arena floor is the bowl's own top face; add the green table and neon rings on it */}
      <mesh position={[0, 0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.6, 28]} />
        <meshStandardMaterial color="#129a45" emissive="#129a45" emissiveIntensity={0.9} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.625, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.1, 1.22, 8]} />
        <meshBasicMaterial color={ACCENT_HEX.magenta} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.625, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.9, 2.0, 8]} />
        <meshBasicMaterial color={ACCENT_HEX.cyan} toneMapped={false} />
      </mesh>
      {/* corner masts */}
      {[0, 2, 4, 6].map((k) => {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        return (
          <group key={k} position={[Math.sin(a) * 2.9, 0.62, Math.cos(a) * 2.9]}>
            <mesh position={[0, 0.5, 0]}>
              <cylinderGeometry args={[0.03, 0.05, 1, 6]} />
              <meshStandardMaterial color="#2a2d3c" metalness={0.8} roughness={0.4} />
            </mesh>
            <mesh position={[0, 1.02, 0]}>
              <sphereGeometry args={[0.07, 8, 8]} />
              <meshBasicMaterial color={gold} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function TowerScene({ selectedId, onSelect, labelRef }: SceneProps) {
  const { camera, gl, invalidate, size } = useThree();
  const get = useThree((s) => s.get);
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const { camera, gl } = get();
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = 36;
    cam.position.set(7.5, 13, 19.5);
    cam.updateProjectionMatrix();
    const controls = new OrbitControls(cam, gl.domElement);
    controls.target.set(0, 5.4, 0);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = false;
    // Horizontal arc only: polar angle is frozen, azimuth limited around the start.
    controls.update();
    const polar = controls.getPolarAngle();
    const az = controls.getAzimuthalAngle();
    controls.minPolarAngle = polar;
    controls.maxPolarAngle = polar;
    controls.minAzimuthAngle = az - 0.9;
    controls.maxAzimuthAngle = az + 0.9;
    controls.rotateSpeed = 0.6;
    controls.update();
    const onChange = () => invalidate();
    controls.addEventListener("change", onChange);
    controlsRef.current = controls;
    invalidate();
    return () => {
      controls.removeEventListener("change", onChange);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [get, invalidate]);

  // Re-render on resize / selection changes (frameloop="demand" otherwise idles).
  useEffect(() => {
    invalidate();
  }, [size, selectedId, invalidate]);

  // Position the HTML tag next to the selected level.
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const el = labelRef.current;
    if (!el) return;
    if (!selectedId) {
      el.style.opacity = "0";
      return;
    }
    const y =
      selectedId === "rooftop"
        ? TOP_Y + 0.6
        : (TOWER_FLOORS.findIndex((f) => f.id === selectedId) + 0.5) * FLOOR_H;
    v.set(0, y, 0).project(camera);
    const rect = gl.domElement.getBoundingClientRect();
    el.style.opacity = "1";
    el.style.transform = `translateY(${((1 - v.y) / 2) * rect.height}px)`;
  });

  return (
    <>
      <fog attach="fog" args={["#06060f", 24, 60]} />
      <hemisphereLight args={["#7a6cff", "#07070f", 0.9]} />
      <directionalLight color="#ff2fb8" intensity={2.2} position={[-8, 6, 6]} />
      <directionalLight color="#19d3ff" intensity={2.2} position={[9, 8, 4]} />
      <directionalLight color="#ffffff" intensity={0.6} position={[0, 12, 10]} />

      {/* podium + ground */}
      <mesh position={[0, -0.3, 0]}>
        <cylinderGeometry args={[octa(3.4), octa(3.7), 0.6, 8]} />
        <meshStandardMaterial color="#0e0f1c" metalness={0.7} roughness={0.4} emissive={ACCENT_HEX.purple} emissiveIntensity={0.08} />
      </mesh>
      <mesh position={[0, -0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[40, 48]} />
        <meshBasicMaterial color="#05050d" />
      </mesh>
      <mesh position={[0, -0.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.9, 4.0, 8]} />
        <meshBasicMaterial color={ACCENT_HEX.purple} toneMapped={false} />
      </mesh>

      {TOWER_FLOORS.map((f, i) => {
        const r = floorRadius(i);
        const sel = f.id === selectedId;
        const hex = ACCENT_HEX[f.accent];
        return (
          <group key={f.id} position={[0, i * FLOOR_H, 0]}>
            <mesh
              position={[0, (FLOOR_H - GAP) / 2, 0]}
              scale={sel ? 1.035 : 1}
              onClick={(e: ThreeEvent<MouseEvent>) => {
                e.stopPropagation();
                onSelect(f.id);
              }}
            >
              <cylinderGeometry args={[octa(r - TAPER), octa(r), FLOOR_H - GAP, 8, 1]} />
              <meshStandardMaterial color="#15162a" metalness={0.65} roughness={0.38} emissive={hex} emissiveIntensity={sel ? 0.5 : 0.04} />
            </mesh>
            <mesh position={[0, FLOOR_H - GAP / 2, 0]}>
              <cylinderGeometry args={[octa(r - TAPER) + 0.05, octa(r - TAPER) + 0.05, GAP * 0.8, 8, 1]} />
              <meshStandardMaterial color={hex} emissive={hex} emissiveIntensity={sel ? 3 : 1.1} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      <Windows floors={TOWER_FLOORS} />
      <Crown selected={selectedId === TOWER_ROOFTOP.id} onSelect={() => onSelect(TOWER_ROOFTOP.id)} />
      <Skyline />
    </>
  );
}

export default function TowerCanvas({
  onReady,
  running,
  selectedId,
  onSelect,
  labelRef,
}: SceneProps & { running: boolean; onReady?: () => void }) {
  useEffect(() => onReady?.(), [onReady]);
  return (
    <Canvas
      // Render on demand only: no continuous loop for the tower.
      frameloop={running ? "demand" : "never"}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "default", toneMapping: THREE.ACESFilmicToneMapping }}
      camera={{ fov: 36, near: 0.1, far: 120, position: [7.5, 13, 19.5] }}
      // Vertical swipes scroll the page; horizontal drags rotate the tower.
      style={{ touchAction: "pan-y" }}
      aria-label="Neon Tower overview"
    >
      <TowerScene selectedId={selectedId} onSelect={onSelect} labelRef={labelRef} />
    </Canvas>
  );
}
