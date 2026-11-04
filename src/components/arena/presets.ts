export type CameraPreset = {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
};

/**
 * Scene units are metres (Y up). The hall spans roughly x/z ∈ [-22.5, 22.5],
 * y ∈ [0, 17]. The centre table sits at the origin; the tunnel and the royal
 * box are on the -Z side.
 */
export const CAMERA_PRESETS: CameraPreset[] = [
  { id: "overview", label: "Overview", position: [0, 11, 19], target: [0, 3, -2] },
  { id: "table", label: "Table", position: [3.6, 2.4, 4.4], target: [0, 0.9, 0] },
  { id: "tunnel", label: "Tunnel", position: [0, 1.7, -4.5], target: [0, 1.5, -15] },
  { id: "royal", label: "Royal box", position: [0, 6, -2], target: [0, 4.6, -12] },
  { id: "upper", label: "Upper tier", position: [-7, 8, 16], target: [0, 2, -4] },
];

export const DEFAULT_PRESET = CAMERA_PRESETS[0];
