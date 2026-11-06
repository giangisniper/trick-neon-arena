import type { Metadata } from "next";
import WorkspaceLoader from "@/components/workspace/WorkspaceLoader";

export const metadata: Metadata = {
  title: "Microsector workspace — Trick Neon (design tool)",
  description: "Internal design tool: isolated preview of one arena microsector with component-level, preview-only editing.",
  robots: { index: false, follow: false },
};

/** Internal design tool (not linked from the site, not indexed). */
export default function Page() {
  return <WorkspaceLoader />;
}
