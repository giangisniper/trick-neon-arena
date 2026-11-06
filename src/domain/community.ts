import type { FactionId } from "./factions";

export type Poll = { id: string; question: string; options: { id: string; label: string }[]; closesAt?: string };

export type SeasonRanking = {
  season: string;
  entries: { playerId: string; points: number; faction?: FactionId }[];
};

export type Tournament = { id: string; name: string; startsAt: string; multiplayerSessionId?: string };
