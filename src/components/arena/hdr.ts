import * as THREE from "three";

/**
 * Upper bound for any lit fragment written to the (half-float) HDR buffer.
 * Half-float overflows at 65504. A low-roughness surface under a point light
 * can exceed that for a few pixels at particular view angles; the resulting
 * Inf then spreads through the bloom blur and the whole frame flashes black.
 * Clamping at the source, in the shader that writes the pixel, fixes it without
 * depending on isnan/isinf (which some GPU compilers optimise away).
 */
export const HDR_MAX = 48;

let installed = false;

export function installHdrClamp() {
  if (installed) return;
  installed = true;
  const chunk = THREE.ShaderChunk.opaque_fragment;
  const patched = chunk.replace(
    "vec4( outgoingLight, diffuseColor.a )",
    `vec4( min( outgoingLight, vec3( ${HDR_MAX.toFixed(1)} ) ), diffuseColor.a )`,
  );
  if (patched === chunk) {
    console.warn("[arena] HDR clamp patch did not apply (three.js shader chunk changed)");
    return;
  }
  THREE.ShaderChunk.opaque_fragment = patched;
}
