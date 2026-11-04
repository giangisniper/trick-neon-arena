"use client";

import { Component, type ReactNode } from "react";

type Props = { fallback: (error: Error, retry: () => void) => ReactNode; children: ReactNode };
type State = { error: Error | null };

/** Turns render/chunk-load/WebGL-creation errors into a visible message instead of a blank view. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("[3D] failed:", error);
  }
  retry = () => this.setState({ error: null });
  render() {
    return this.state.error ? this.props.fallback(this.state.error, this.retry) : this.props.children;
  }
}
