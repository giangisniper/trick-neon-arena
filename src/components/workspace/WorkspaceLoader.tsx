"use client";

import dynamic from "next/dynamic";

/** The workspace is a design tool: code-split, client-only, never part of the public pages' bundles. */
const WorkspaceApp = dynamic(() => import("./WorkspaceApp"), { ssr: false, loading: () => <div className="fixed inset-0 flex items-center justify-center bg-[#0a0d16] text-sm text-white/60">Loading workspace…</div> });

export default function WorkspaceLoader() {
  return <WorkspaceApp />;
}
