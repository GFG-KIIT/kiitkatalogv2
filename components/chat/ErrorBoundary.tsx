"use client";

import { Component, type ReactNode } from "react";
import { logError } from "@/lib/logger";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Shown in place of the crashed subtree. Keep it small — this wraps individual messages. */
  fallback: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    logError("ErrorBoundary", error);
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
