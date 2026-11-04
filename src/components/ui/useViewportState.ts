"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Tracks how close an element is to the viewport.
 *  - near:    within `margin` of the viewport (start loading / keep mounted)
 *  - visible: actually on screen (render loops should run only now)
 * `everNear` stays true once the element has been near, so heavy chunks load
 * once and are never fetched for visitors who don't scroll there.
 */
export function useViewportState<T extends HTMLElement>(margin = "60%") {
  const ref = useRef<T | null>(null);
  const [state, setState] = useState({ near: false, visible: false, everNear: false });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      // No IntersectionObserver: behave as always visible rather than never loading.
      setState({ near: true, visible: true, everNear: true });
      return;
    }
    const nearObs = new IntersectionObserver(
      ([e]) => setState((s) => ({ ...s, near: e.isIntersecting, everNear: s.everNear || e.isIntersecting })),
      { rootMargin: `${margin} 0px ${margin} 0px` },
    );
    const visObs = new IntersectionObserver(([e]) => setState((s) => ({ ...s, visible: e.isIntersecting })), {
      threshold: 0.01,
    });
    nearObs.observe(el);
    visObs.observe(el);
    return () => {
      nearObs.disconnect();
      visObs.disconnect();
    };
  }, [margin]);

  return { ref, ...state };
}
