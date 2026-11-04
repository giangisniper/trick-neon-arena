/** Provisional faction ids. Names must be verified against the game before launch. */
export type FactionId = "drones" | "glitch" | "syndicate";

export type FactionWar = {
  id: string;
  season: string;
  factions: FactionId[];
  /** Filled by a future ranking service. */
  scores?: Partial<Record<FactionId, number>>;
};
