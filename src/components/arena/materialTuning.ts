/** Material tuning shared by the arena renderer and the component workspace (pure data, no three.js). */
export type Tune = {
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
export const MATERIAL_TUNING: Record<string, Tune> = {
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

