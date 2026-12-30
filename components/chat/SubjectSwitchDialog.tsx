"use client";

import { useEffect } from "react";

interface SubjectSwitchDialogProps {
  open: boolean;
  fromSubject: string;
  toSubject: string;
  onChoose: (startNew: boolean) => void;
  onCancel: () => void;
}

export function SubjectSwitchDialog({
  open,
  fromSubject,
  toSubject,
  onChoose,
  onCancel,
}: SubjectSwitchDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="subject-switch-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
    >
      <div className="w-full max-w-sm rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg">
        <h3
          id="subject-switch-title"
          className="text-base font-semibold text-foreground"
        >
          Switch to {toSubject}?
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          You&apos;re mid-conversation on {fromSubject}. Starting a new chat
          keeps your notes from mixing between subjects.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onChoose(true)}
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors duration-75 hover:bg-[var(--primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Start a new chat for {toSubject}
          </button>
          <button
            type="button"
            onClick={() => onChoose(false)}
            className="rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors duration-75 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Continue here anyway
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors duration-75 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
