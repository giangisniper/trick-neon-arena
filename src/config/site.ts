/**
 * Site-wide configuration. Edit here, not inside components.
 *
 * External URLs are intentionally `null` until real ones are provided; the UI
 * renders a "coming soon" state for any link that is not configured.
 */

export const SITE = {
  name: "Trick Neon",
  tagline: "Three factions. A world to explore. Your place to claim.",
  description:
    "Trick Neon is a futuristic cyberpunk strategic card game. Explore the Neon Arena and the Neon Tower.",
} as const;

/** TODO(developer): fill in real URLs. Do not commit guessed links. */
export const LINKS: {
  download: string | null;
  discord: string | null;
  social: string | null;
  press: string | null;
} = {
  download: null,
  discord: null,
  social: null,
  press: null,
};

export const isConfigured = (url: string | null): url is string => typeof url === "string" && url.length > 0;

export type NavItem = { id: string; label: string; href: string };

export const NAV: NavItem[] = [
  { id: "top", label: "Home", href: "#top" },
  { id: "game", label: "The Game", href: "#game" },
  { id: "arena", label: "The Arena", href: "#arena" },
  { id: "tower", label: "The Tower", href: "#tower" },
  { id: "community", label: "Community", href: "#community" },
  { id: "news", label: "News / Media", href: "#news" },
];

export const HERO = {
  eyebrow: "Futuristic cyberpunk strategic card game",
  headline: "Enter the world of Trick Neon",
  support: SITE.tagline,
  primaryCta: "Download the Game",
  secondaryCta: "Explore the World",
} as const;

/** Provisional faction labels. Descriptions are deliberately absent until verified. */
export const FACTIONS = [
  { id: "drones", label: "DRONES", accent: "cyan" },
  { id: "glitch", label: "GLITCH", accent: "magenta" },
  { id: "syndicate", label: "SYNDICATE", accent: "gold" },
] as const;

export const COMMUNITY_CARDS = [
  { id: "hub", title: "Community Hub", body: "A place for players to meet, talk strategy and show off.", status: "Coming soon" },
  { id: "competitions", title: "Competitions", body: "Seasonal events and tournaments will be announced here.", status: "Coming soon" },
  { id: "rankings", title: "Rankings", body: "Seasonal standings for players and factions.", status: "Coming soon" },
] as const;

export const NEWS_PLACEHOLDERS = [
  { id: "n1", title: "Latest news", body: "Announcements and patch notes will appear here." },
  { id: "n2", title: "Media gallery", body: "Screenshots, trailers and artwork." },
  { id: "n3", title: "Press kit", body: "Logos and assets for creators and press." },
] as const;
