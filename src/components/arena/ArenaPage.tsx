"use client";

import ArenaExperience from "./ArenaLoader";
import { useViewportState } from "@/components/ui/useViewportState";

/** /arena: the same standalone experience, filling the viewport. */
export default function ArenaPage() {
  const { ref, visible } = useViewportState<HTMLDivElement>("0%");
  return (
    <div ref={ref} className="fixed inset-0">
      <ArenaExperience active={visible} variant="page" />
    </div>
  );
}
