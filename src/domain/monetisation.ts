/** Future: sponsorship / advertising placements inside the arena or tower. */
export type SponsorSlot = {
  id: string;
  placement: "arena-screen" | "tower-floor" | "website-banner";
  sponsorName?: string;
};
