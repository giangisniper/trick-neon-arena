import type { EditOp, Vec3 } from "./editMath";

/** One component as exported by scripts/build-workspace-data.mjs. */
export type WsComponent = {
  id: string; m: number; type: string; typeName: string; desc: string; kind: "original" | "prototype" | "seat";
  node: string[]; source: Record<string, unknown>;
  blocks: { node: string; primitive: number; block: number }[]; seatNode?: string;
  box: { lo: Vec3; hi: Vec3 } | null;
  center: Vec3; dims: Vec3; worldCenter: Vec3; yawDeg: number; pitchDeg?: number;
  material?: string; adjacent: string[]; carriesSeats?: string[];
  editable: { independent: boolean; how: string }; protected: boolean; shared: boolean; crosses: string[]; status: string; present: boolean;
};
export type WsEditLayer = { id: string; label?: string; approved?: string; ops: EditOp[] };
export type WsData = {
  schema: number; sector: string; micro: number; microName: string; sectorLabel: string; angleDeg: number; glb: string;
  context: number[]; components: WsComponent[]; approvedEdits: WsEditLayer[];
};
export type CompareMode = "after" | "before" | "overlay";
export type ViewName = "perspective" | "front" | "side" | "top";
export const TYPE_COLORS: Record<string, string> = {
  RG: "#ffb347", PA: "#d9a066", CR: "#ffd166", MV: "#6c8ebf", MO: "#8f6cbf", PV: "#3ddc97", SC: "#4aa3ff", PL: "#31e0e0",
  CL: "#ff7f7f", TR: "#b8b8c8", VT: "#7fe0ff", CP: "#8ca0c0", NE: "#ff4fd8", PO: "#ff9a3d", SE: "#cfd8ff",
};
