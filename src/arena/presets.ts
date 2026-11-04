import type { Vec3 } from "./types";

export type CameraPreset = {
  id: string;
  label: string;
  /** Camera position; may depend on the viewport aspect ratio (w / h). */
  position: (aspect: number) => Vec3;
  target: Vec3;
};

/**
 * The overview has to show the whole octagonal hall and the green table at
 * once. Landscape screens use a corner bird's-eye from above the roofline
 * (the rooftop is open-air); portrait phones (narrow horizontal field of view)
 * go higher and nearly top-down instead of moving back.
 */
function overviewPosition(aspect: number): Vec3 {
  if (aspect >= 1.15) return [9, 27, 19];
  if (aspect >= 0.8) return [10, 27, 14];
  return [6, 31, 9];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: "overview", label: "Overview", position: overviewPosition, target: [0, 1, -1] },
  { id: "table", label: "Table", position: () => [3.6, 2.4, 4.4], target: [0, 0.9, 0] },
  { id: "tunnel", label: "Tunnel", position: () => [0, 1.7, -4.5], target: [0, 1.5, -15] },
  { id: "royal", label: "Royal box", position: () => [0, 6, -2], target: [0, 4.6, -12] },
  { id: "upper", label: "Upper tier", position: () => [-7, 9.2, 16], target: [0, 2, -4] },
];

export const DEFAULT_PRESET = CAMERA_PRESETS[0];
