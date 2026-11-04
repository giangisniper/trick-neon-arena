import type { FactionId } from "./factions";
import type { SeatId } from "@/arena/seats";

/** Future: one account shared by the website and the Trick Neon game. */
export type PlayerIdentity = {
  /** Stable id issued by the (future) shared auth service. */
  playerId: string;
  nickname: string;
  faction?: FactionId;
};

export type PlayerProfile = PlayerIdentity & {
  avatarUrl?: string;
  /** Permanent personal seat in the arena, if claimed. */
  seatId?: SeatId;
};
