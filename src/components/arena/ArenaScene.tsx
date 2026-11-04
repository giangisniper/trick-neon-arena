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
import type { CameraPreset } from "./presets";
import { DEFAULT_PRESET } from "./presets";

export type FlyRequest = { preset: CameraPreset; nonce: number };

type Props = {
  model: THREE.Object3D;
  bloom: boolean;
  /** Reduced-cost settings for phones/tablets. */
  lowPower: boolean;
  fly: FlyRequest;
};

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
      vec4 c = texture2D(tDiffuse, vUv);
      if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(0.0);
      gl_FragColor = vec4(min(c.rgb, vec3(32.0)), 1.0);
    }`,
};

const BACKGROUND = new THREE.Color("#04040a");

/** Neon-coloured fill lights. The GLB contains no light sources of its own. */
const LIGHTS: {
  color: string;
  intensity: number;
  position: [number, number, number];
  distance: number;
}[] = [
  { color: "#ff2fb8", intensity: 90, position: [-9, 5, 6], distance: 40 },
  { color: "#12c8ff", intensity: 90, position: [9, 5, 6], distance: 40 },
  { color: "#ff9a47", intensity: 40, position: [0, 6, -12], distance: 24 },
  { color: "#ffffff", intensity: 60, position: [0, 15, 0], distance: 40 },
];

function Lights({ lowPower }: { lowPower: boolean }) {
  const lights = lowPower ? LIGHTS.slice(0, 3) : LIGHTS;
  return (
    <>
      <hemisphereLight args={["#6a6aa8", "#10101c", 0.35]} />
      {lights.map((l, i) => (
        <pointLight
          key={i}
          color={l.color}
          intensity={l.intensity}
          position={l.position}
          distance={l.distance}
          decay={1.6}
        />
      ))}
    </>
  );
}

export default function ArenaScene({ model, bloom, lowPower, fly }: Props) {
  const { gl, scene, camera, size } = useThree();
  // Effects mutate three.js objects owned by R3F's store; read them through
  // get() so the mutation isn't attributed to values returned from a hook.
  const get = useThree((s) => s.get);
  const controlsRef = useRef<OrbitControls | null>(null);
  const flight = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  // --- scene globals: background, fog, image based lighting -----------------
  useEffect(() => {
    const { scene, gl } = get();
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevEnv = scene.environment;
    scene.background = BACKGROUND;
    // Cheap stand-in for the exported (unusable) Nebbia volume.
    scene.fog = new THREE.FogExp2("#0a0716", 0.012);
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
    cam.near = 0.05;
    cam.far = 150;
    cam.updateProjectionMatrix();
    cam.position.set(...DEFAULT_PRESET.position);

    const controls = new OrbitControls(cam, gl.domElement);
    controls.target.set(...DEFAULT_PRESET.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.4;
    controls.maxDistance = 45;
    controls.maxPolarAngle = Math.PI * 0.97;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 0.9;
    controls.rotateSpeed = 0.6;
    controls.panSpeed = 0.8;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.update();
    // A manual gesture always cancels a camera flight in progress.
    const cancel = () => {
      flight.current = null;
    };
    controls.addEventListener("start", cancel);
    controlsRef.current = controls;
    return () => {
      controls.removeEventListener("start", cancel);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [get]);

  useEffect(() => {
    if (fly.nonce === 0) return;
    flight.current = {
      pos: new THREE.Vector3(...fly.preset.position),
      target: new THREE.Vector3(...fly.preset.target),
    };
  }, [fly]);

  // --- post processing -------------------------------------------------------
  const composer = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(size.width, size.height, {
      type: THREE.HalfFloatType,
      samples: lowPower ? 2 : 4,
    });
    const c = new EffectComposer(gl, rt);
    c.addPass(new RenderPass(scene, camera));
    // Blur spreads any NaN/Inf pixel (from degenerate geometry or specular
    // spikes in the half-float buffer) over the whole frame, so sanitise first.
    c.addPass(new ShaderPass(SANITIZE_SHADER));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      lowPower ? 0.7 : 0.9,
      0.55,
      0.9,
    );
    c.addPass(bloomPass);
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

  // --- frame loop ------------------------------------------------------------
  useFrame((_, delta) => {
    const controls = controlsRef.current;
    const f = flight.current;
    if (controls && f) {
      const k = 1 - Math.exp(-4.5 * Math.min(delta, 0.05));
      camera.position.lerp(f.pos, k);
      controls.target.lerp(f.target, k);
      if (
        camera.position.distanceToSquared(f.pos) < 1e-3 &&
        controls.target.distanceToSquared(f.target) < 1e-3
      ) {
        flight.current = null;
      }
    }
    controls?.update();
    if (bloom) composer.render(delta);
    else gl.render(scene, camera);
  }, 1);

  return (
    <>
      <Lights lowPower={lowPower} />
      <primitive object={model} />
    </>
  );
}
