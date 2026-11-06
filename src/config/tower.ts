/**
 * Neon Tower content. EVERYTHING here is editable placeholder data.
 *
 * - The number of floors, their names and the floor -> chapter mapping have NOT
 *   been verified against the game. `provisional: true` makes the UI say so.
 * - No lore is written here on purpose. Add `details` once the game
 *   documentation / assets confirm them.
 * - Floor 1 is the lowest level; the Neon Arena (rooftop) sits above the last one.
 */

export type ChapterLabel = "DRONES" | "GLITCH" | "SYNDICATE";
export type Accent = "cyan" | "magenta" | "purple" | "gold" | "green";

export type TowerFloor = {
  id: string;
  /** 1 = lowest floor. */
  level: number;
  name: string;
  /** Provisional chapter label shown in the info panel; null = unassigned. */
  chapter: ChapterLabel | null;
  accent: Accent;
  /** True until the mapping is verified against the game. */
  provisional: boolean;
  summary: string;
  /** Optional verified facts; rendered as a list when present. */
  details?: string[];
};

export const TOWER_LAYOUT = {
  /** Set to false once the floor list below reflects the real game. */
  placeholderLayout: true,
  placeholderNote:
    "Prototype layout: floor count, names and chapter mapping are placeholders until verified against the game.",
};

const PENDING = "Environment details to be confirmed with the game's documentation and assets.";

export const TOWER_FLOORS: TowerFloor[] = [
  { id: "f1", level: 1, name: "Level 01", chapter: "DRONES", accent: "cyan", provisional: true, summary: PENDING },
  { id: "f2", level: 2, name: "Level 02", chapter: "DRONES", accent: "cyan", provisional: true, summary: PENDING },
  { id: "f3", level: 3, name: "Level 03", chapter: "DRONES", accent: "cyan", provisional: true, summary: PENDING },
  { id: "f4", level: 4, name: "Level 04", chapter: "GLITCH", accent: "magenta", provisional: true, summary: PENDING },
  { id: "f5", level: 5, name: "Level 05", chapter: "GLITCH", accent: "magenta", provisional: true, summary: PENDING },
  { id: "f6", level: 6, name: "Level 06", chapter: "GLITCH", accent: "magenta", provisional: true, summary: PENDING },
  { id: "f7", level: 7, name: "Level 07", chapter: "SYNDICATE", accent: "purple", provisional: true, summary: PENDING },
  { id: "f8", level: 8, name: "Level 08", chapter: "SYNDICATE", accent: "purple", provisional: true, summary: PENDING },
  { id: "f9", level: 9, name: "Level 09", chapter: "SYNDICATE", accent: "purple", provisional: true, summary: PENDING },
];

/** The rooftop crown: the Neon Arena. Selectable like a floor, but links to the arena section. */
export const TOWER_ROOFTOP = {
  id: "rooftop",
  name: "Neon Arena",
  subtitle: "Open-air rooftop · top of the tower",
  summary: "The Neon Arena crowns the tower on an open-air rooftop. It is the home of the community.",
  accent: "gold" as Accent,
};

export const ACCENT_HEX: Record<Accent, string> = {
  cyan: "#19d3ff",
  magenta: "#ff2fb8",
  purple: "#9b5cff",
  gold: "#f5b942",
  green: "#2fd47a",
};
