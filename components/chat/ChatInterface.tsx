"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Lock, Send, Sparkles, Square, Trash2 } from "lucide-react";
import { useChat } from "@/hooks/useChat";
import type { SubjectOption } from "@/lib/types/chat";
import { cn } from "@/lib/utils";
import { ErrorBoundary } from "@/components/chat/ErrorBoundary";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { SubjectSwitchDialog } from "@/components/chat/SubjectSwitchDialog";

const DEFAULT_SUBJECTS: SubjectOption[] = [
  { id: "universal-human-values", name: "Universal Human Values" },
  { id: "computer-networks", name: "Computer Networks" },
  { id: "operating-systems", name: "Operating Systems" },
  { id: "dbms", name: "DBMS" },
  { id: "data-structures", name: "Data Structures" },
  { id: "machine-learning", name: "Machine Learning" },
];

interface ChatInterfaceProps {
  /** Passed by the server so AI_ENABLED is never exposed as a public secret. */
  enabled?: boolean;
  /** Opaque per-user key for namespacing stored chats. */
  userKey: string;
  /** MongoDB Subject _id when embedded in kiitkatalogv2 /subject/[id]/chat. */
  subjectId?: string;
  /** Display name of the active subject. */
  initialSubject?: string;
  /** Subject code (e.g. CS21001) shown in the scope pill. */
  subjectCode?: string;
  /** Optional list of subjects for standalone mode. Omit when scoped to one subjectId. */
  subjects?: SubjectOption[];
}

export function ChatInterface({
  enabled = true,
  userKey,
  subjectId: lockedSubjectId,
  initialSubject = DEFAULT_SUBJECTS[0].name,
  subjectCode,
  subjects = DEFAULT_SUBJECTS,
}: ChatInterfaceProps) {
  const [pendingSubject, setPendingSubject] = useState<SubjectOption | null>(
    null
  );
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingProceedRef = useRef<((startNew: boolean) => void) | null>(null);

  const {
    session,
    subject,
    subjectId,
    status,
    error,
    privateMode,
    setPrivateMode,
    sendMessage,
    stopStreaming,
    clearHistory,
    requestSubjectSwitch,
  } = useChat({
    subjectId: lockedSubjectId,
    subjectName: initialSubject,
    userKey,
  });

  const isBusy = status === "streaming";
  const messages = session?.messages ?? [];
  const lastMessageContent = messages[messages.length - 1]?.content;

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages.length, lastMessageContent]);

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 96) + "px";
  }, []);

  if (!enabled) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4 text-center">
        <div className="max-w-md rounded-lg border border-border bg-card p-6">
          <p className="text-sm font-semibold text-foreground">
            AI assistant is not enabled
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Set{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              AI_ENABLED=true
            </code>{" "}
            on the server after the protected{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              /api/chat
            </code>{" "}
            route is deployed.
          </p>
        </div>
      </main>
    );
  }

  function selectSubject(nextIdOrName: string) {
    const match =
      subjects.find(
        (s) => s.id === nextIdOrName || s.name === nextIdOrName
      ) ?? { id: nextIdOrName, name: nextIdOrName };
    if (match.name === subject && match.id === subjectId) return;

    const { needsConfirmation, proceed } = requestSubjectSwitch(
      match.name,
      match.id
    );
    if (needsConfirmation) {
      setPendingSubject(match);
      pendingProceedRef.current = proceed;
    } else {
      proceed(false);
    }
  }

  function confirmSubjectSwitch(startNew: boolean) {
    pendingProceedRef.current?.(startNew);
    setPendingSubject(null);
    pendingProceedRef.current = null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    await sendMessage(text);
  }

  const isStandalone = !lockedSubjectId;

  return (
    <div
      className="flex flex-1 flex-col overflow-hidden bg-background text-foreground min-h-0"
      style={{ maxHeight: "100dvh" }}
    >
      {/* ── Top controls bar ───────────────────────────────────────────── */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary">
            <Sparkles className="size-3.5 text-primary-foreground" />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            KIITKatalog AI
          </span>
          {isStandalone && (
            <>
              <label className="sr-only" htmlFor="subject">
                Subject
              </label>
              <select
                id="subject"
                value={subjectId ?? subject}
                onChange={(event) => selectSubject(event.target.value)}
                className="rounded-md border border-border bg-background px-2.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {subjects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={privateMode}
              onChange={(event) => setPrivateMode(event.target.checked)}
              className="accent-[var(--primary)]"
            />
            <Lock className="size-3" />
            Private chat
          </label>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Clear this browser's stored chat history?")) {
                clearHistory();
              }
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors duration-75 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trash2 className="size-3" />
            Clear history
          </button>
        </div>
      </header>

      {privateMode && (
        <p className="border-b border-border bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground">
          Private chat — this conversation is not saved in this browser.
        </p>
      )}

      {/* ── Messages area ──────────────────────────────────────────────── */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 sm:px-8">
          {messages.length === 0 && (
            <div className="flex flex-col items-center py-12 text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-primary">
                <Sparkles className="size-6 text-primary-foreground" />
              </div>
              <h2 className="mb-1 text-base font-semibold text-foreground">
                Ask anything about {subject}
              </h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                Answers are generated from the subject-scoped KIITKatalog AI
                service. Verify important exam details against your course
                material.
              </p>
            </div>
          )}

          {messages.map((message) => (
            <ErrorBoundary
              key={message.id}
              fallback={
                <p className="text-center text-xs text-destructive">
                  This message could not be displayed.
                </p>
              }
            >
              <MessageBubble message={message} />
            </ErrorBoundary>
          ))}

          {error && (
            <p role="alert" className="text-center text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>

      {/* ── Input bar ──────────────────────────────────────────────────── */}
      <form
        onSubmit={submit}
        className="border-t border-border bg-background/95 backdrop-blur-sm"
      >
        <div className="mx-auto max-w-3xl px-4 py-3 sm:px-8">
          <div className="mb-2 flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-primary" />
            <span className="text-[10px] font-medium text-muted-foreground">
              Scoped to {subjectCode ? `${subjectCode} · ` : ""}
              {subject}
            </span>
          </div>

          <div className="flex items-end gap-2 rounded-lg border border-border bg-background shadow-sm transition-all duration-75 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                resizeTextarea();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submit(event);
                }
              }}
              placeholder={`Ask about ${subject}...`}
              rows={1}
              maxLength={2000}
              disabled={isBusy}
              className="max-h-24 flex-1 resize-none bg-transparent px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:opacity-50"
            />
            {isBusy ? (
              <button
                type="button"
                onClick={stopStreaming}
                aria-label="Stop generating"
                className="mb-2 mr-2 flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground transition-colors duration-75 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Square className="size-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className={cn(
                  "mb-2 mr-2 flex size-8 shrink-0 items-center justify-center rounded-md transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  input.trim()
                    ? "bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]"
                    : "cursor-not-allowed bg-muted text-muted-foreground"
                )}
              >
                <Send className="size-3.5" />
              </button>
            )}
          </div>

          <p className="mt-2 text-center text-[10px] text-muted-foreground">
            Answers are AI-generated from PYQ data. Verify before your exam.
          </p>
        </div>
      </form>

      <SubjectSwitchDialog
        open={pendingSubject !== null}
        fromSubject={subject}
        toSubject={pendingSubject?.name ?? ""}
        onChoose={confirmSubjectSwitch}
        onCancel={() => {
          setPendingSubject(null);
          pendingProceedRef.current = null;
        }}
      />
    </div>
  );
}
