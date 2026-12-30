"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChatApiError,
  streamChat,
  type StreamChatMetadata,
} from "@/lib/chat-api";
import {
  appendMessage,
  clearAllData,
  createSession,
  detectSubjectSwitch,
  getActiveSessionId,
  getLatestSessionForSubject,
  getSession,
  getSlidingWindow,
  markSubjectBoundary,
  setStorageScope,
} from "@/lib/storageManager";
import { CONFIG, type ChatMessage, type ChatSession } from "@/lib/types/chat";

export type ChatStatus = "idle" | "streaming";

export interface UseChatOptions {
  subjectId?: string;
  subjectName: string;
  /** Opaque per-user key that namespaces chat history in localStorage. */
  userKey: string;
}

export interface UseChatResult {
  session: ChatSession | null;
  subject: string;
  subjectId?: string;
  status: ChatStatus;
  error: string | null;
  privateMode: boolean;
  setPrivateMode: (enabled: boolean) => void;
  sendMessage: (text: string) => Promise<void>;
  stopStreaming: () => void;
  clearHistory: () => void;
  requestSubjectSwitch: (
    newSubject: string,
    newSubjectId?: string
  ) => {
    needsConfirmation: boolean;
    proceed: (startNew: boolean) => void;
  };
}

function createMessage(
  role: ChatMessage["role"],
  content: string
): ChatMessage {
  return { id: crypto.randomUUID(), role, content, createdAt: Date.now() };
}

function createPrivateSession(
  subject: string,
  subjectId?: string
): ChatSession {
  return {
    id: crypto.randomUUID(),
    subjectId,
    subject,
    title: "New chat (private)",
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function restoreSession(
  fallbackSubject: string,
  fallbackSubjectId?: string
): { session: ChatSession | null; subject: string; subjectId?: string } {
  if (typeof window === "undefined") {
    return {
      session: null,
      subject: fallbackSubject,
      subjectId: fallbackSubjectId,
    };
  }
  if (fallbackSubjectId) {
    const scoped = getLatestSessionForSubject(
      fallbackSubjectId,
      fallbackSubject
    );
    return scoped
      ? {
          session: scoped,
          subject: fallbackSubject,
          subjectId: scoped.subjectId ?? fallbackSubjectId,
        }
      : {
          session: null,
          subject: fallbackSubject,
          subjectId: fallbackSubjectId,
        };
  }
  const activeId = getActiveSessionId();
  const session = activeId ? getSession(activeId) : null;
  return session
    ? { session, subject: session.subject, subjectId: session.subjectId }
    : {
        session: null,
        subject: fallbackSubject,
        subjectId: fallbackSubjectId,
      };
}

export function useChat({
  subjectName: initialSubject,
  subjectId: initialSubjectId,
  userKey,
}: UseChatOptions): UseChatResult {

  const [session, setSession] = useState<ChatSession | null>(null);
  const [subject, setSubject] = useState(initialSubject);
  const [subjectId, setSubjectId] = useState<string | undefined>(
    initialSubjectId
  );
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [privateMode, setPrivateModeState] = useState(false);

  const subjectRef = useRef(subject);
  const subjectIdRef = useRef(subjectId);
  const privateModeRef = useRef(privateMode);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  // The display name arrives after the first render. Track it separately so
  // that its arrival never reloads history (which would undo private mode).
  const initialSubjectRef = useRef(initialSubject);
  useEffect(() => {
    initialSubjectRef.current = initialSubject;
    subjectRef.current = initialSubject;
    queueMicrotask(() => setSubject(initialSubject));
  }, [initialSubject]);

  useEffect(() => {
    let active = true;
    setStorageScope(userKey);
    queueMicrotask(() => {
      if (!active || privateModeRef.current) return;
      const restored = restoreSession(
        initialSubjectRef.current,
        initialSubjectId
      );
      setSession(restored.session);
      setSubject(restored.subject);
      setSubjectId(restored.subjectId);
    });
    return () => {
      active = false;
    };
  }, [initialSubjectId, userKey]);

  useEffect(() => {
    subjectRef.current = subject;
  }, [subject]);

  useEffect(() => {
    subjectIdRef.current = subjectId;
  }, [subjectId]);

  useEffect(() => {
    privateModeRef.current = privateMode;
  }, [privateMode]);

  // Abort any in-flight stream on unmount to prevent state updates after unmount.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const setPrivateMode = useCallback((enabled: boolean) => {
    privateModeRef.current = enabled;
    setPrivateModeState(enabled);
    setSession(
      enabled
        ? createPrivateSession(subjectRef.current, subjectIdRef.current)
        : createSession(subjectRef.current, subjectIdRef.current)
    );
  }, []);

  const ensureSession = useCallback(() => {
    if (session) return session;
    const created = privateModeRef.current
      ? createPrivateSession(subjectRef.current, subjectIdRef.current)
      : createSession(subjectRef.current, subjectIdRef.current);
    setSession(created);
    return created;
  }, [session]);

  const stopStreaming = useCallback(() => abortRef.current?.abort(), []);

  const clearHistory = useCallback(() => {
    abortRef.current?.abort();
    clearAllData();
    setError(null);
    setSession(
      privateModeRef.current
        ? createPrivateSession(subjectRef.current, subjectIdRef.current)
        : null
    );
  }, []);

  const requestSubjectSwitch = useCallback(
    (newSubject: string, newSubjectId?: string) => {
      const needsConfirmation = detectSubjectSwitch(
        session,
        newSubject,
        newSubjectId
      );
      return {
        needsConfirmation,
        proceed: (startNew: boolean) => {
          if (startNew || !session) {
            setSession(
              privateModeRef.current
                ? createPrivateSession(newSubject, newSubjectId)
                : createSession(newSubject, newSubjectId)
            );
          } else if (privateModeRef.current) {
            setSession({
              ...session,
              subjectId: newSubjectId ?? session.subjectId,
              subject: newSubject,
              subjectBoundaryIndex: session.messages.length,
            });
          } else {
            setSession(
              markSubjectBoundary(session, newSubject, newSubjectId)
            );
          }
          setSubject(newSubject);
          setSubjectId(newSubjectId);
        },
      };
    },
    [session]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      if (inFlightRef.current) return;
      const text = rawText.trim().slice(0, CONFIG.MAX_PROMPT_CHARS);
      if (!text) return;

      inFlightRef.current = true;
      setError(null);
      const assistantId = crypto.randomUUID();
      const placeholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: Date.now(),
        isStreaming: true,
      };
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("streaming");
      let finalText = "";
      let finalMeta: StreamChatMetadata = {};
      let sessionId: string | undefined;

      try {
        const active = ensureSession();
        sessionId = active.id;
        const userMessage = createMessage("user", text);
        const withUser = {
          ...active,
          messages: [...active.messages, userMessage],
        };
        if (!privateModeRef.current) appendMessage(active.id, userMessage);
        setSession({
          ...withUser,
          messages: [...withUser.messages, placeholder],
        });

        const result = await streamChat({
          subjectId: subjectIdRef.current,
          subject: subjectRef.current,
          messages: getSlidingWindow(withUser),
          signal: controller.signal,
          onToken: (partial, metadata) => {
            finalText = partial;
            finalMeta = metadata;
            setSession((current) =>
              current
                ? {
                    ...current,
                    messages: current.messages.map((message) =>
                      message.id === assistantId
                        ? { ...message, content: partial, ...metadata }
                        : message
                    ),
                  }
                : current
            );
          },
        });

        finalText = result.text;
        finalMeta = result.metadata;
        const finalMessage: ChatMessage = {
          ...placeholder,
          content: finalText,
          ...finalMeta,
          isStreaming: false,
        };
        if (!privateModeRef.current) appendMessage(sessionId, finalMessage);
        setSession((current) =>
          current
            ? {
                ...current,
                messages: current.messages.map((message) =>
                  message.id === assistantId ? finalMessage : message
                ),
              }
            : current
        );
      } catch (caught) {
        const aborted = (caught as Error).name === "AbortError";
        const message =
          caught instanceof ChatApiError && caught.status === 429
            ? "The AI service is busy. Please wait a moment and try again."
            : aborted
              ? null
              : "The AI service is unavailable right now. Please try again.";
        if (message) setError(message);
        const partial: ChatMessage = {
          ...placeholder,
          content: finalText,
          ...finalMeta,
          isStreaming: false,
        };
        if (sessionId && finalText && !privateModeRef.current) {
          appendMessage(sessionId, partial);
        }
        setSession((current) =>
          current
            ? {
                ...current,
                messages: finalText
                  ? current.messages.map((chatMessage) =>
                      chatMessage.id === assistantId ? partial : chatMessage
                    )
                  : current.messages.filter(
                      (chatMessage) => chatMessage.id !== assistantId
                    ),
              }
            : current
        );
      } finally {
        abortRef.current = null;
        inFlightRef.current = false;
        setStatus("idle");
      }
    },
    [ensureSession]
  );

  return {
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
  };
}
