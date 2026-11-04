"use client";

import dynamic from "next/dynamic";

// WebGL needs the browser, so the viewer is excluded from server rendering
// (`ssr: false` is only allowed inside a Client Component) and lives in its own
// chunk: visitors who never reach the arena never download three.js.
const ArenaExperience = dynamic(() => import("./ArenaExperience"), { ssr: false });

export default ArenaExperience;
