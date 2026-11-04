"use client";

import dynamic from "next/dynamic";

// WebGL needs the browser, so the viewer is excluded from server rendering.
// `ssr: false` is only allowed inside a Client Component.
const ArenaViewer = dynamic(() => import("./ArenaViewer"), { ssr: false });

export default function ArenaViewerLoader() {
  return <ArenaViewer />;
}
