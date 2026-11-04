"use client";

import dynamic from "next/dynamic";

// Separate chunk: the tower canvas is only fetched when the section nears the viewport.
const TowerCanvas = dynamic(() => import("./TowerCanvas"), { ssr: false });

export default TowerCanvas;
