"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import StatusPanel from "@/components/ui/StatusPanel";

// WebGL needs the browser, so the viewer is excluded from server rendering
// (`ssr: false` is only allowed inside a Client Component) and lives in its own
// chunk: visitors who never reach the arena never download three.js.
const ArenaExperience = dynamic(() => import("./ArenaExperience"), {
  ssr: false,
  loading: () => <StatusPanel tone="loading" title="Loading 3D viewer" />,
});

type Props = React.ComponentProps<typeof ArenaExperience>;

/** Chunk-load failures (offline, blocked asset requests) end up here, with a retry. */
export default function ArenaLoader(props: Props) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  // A blocked/failed script chunk never rejects visibly; this timer lives here (not in the
  // lazy fallback, which React may remount) and turns endless spinning into a message.
  useEffect(() => {
    if (ready) return;
    const t = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(t);
  }, [ready]);
  if (slow && !ready) {
    return (
      <StatusPanel
        tone="error"
        title="The 3D viewer is taking too long"
        detail="The 3D scripts did not finish loading. Check your connection, then reload."
        actions={[{ label: "Reload page", onClick: () => window.location.reload() }]}
      />
    );
  }
  return (
    <ErrorBoundary
      key={attempt}
      fallback={(error) => (
        <StatusPanel
          tone="error"
          title="The 3D viewer could not start"
          detail={error.message}
          actions={[{ label: "Reload page", onClick: () => window.location.reload() }, { label: "Try again", onClick: () => setAttempt((a) => a + 1) }]}
        />
      )}
    >
      <ArenaExperience {...props} onReady={onReady} />
    </ErrorBoundary>
  );
}
