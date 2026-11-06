"use client";

import dynamic from "next/dynamic";
import StatusPanel from "@/components/ui/StatusPanel";

// Separate chunk: the tower canvas is only fetched when the section nears the viewport.
const TowerCanvas = dynamic(() => import("./TowerCanvas"), {
  ssr: false,
  loading: () => <StatusPanel tone="loading" title="Loading tower view" />,
});

export default TowerCanvas;
