"use client";

import ArenaExperience from "./ArenaLoader";

/**
 * /arena: the same standalone experience, filling the viewport. It is always
 * on screen, so it is always active (no IntersectionObserver involved).
 */
export default function ArenaPage() {
  return (
    <div className="fixed inset-0">
      <ArenaExperience active variant="page" />
    </div>
  );
}
