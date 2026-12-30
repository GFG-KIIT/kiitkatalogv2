import { ChatMessage, ChatSession, CONFIG } from "@/lib/types/chat";

function assertBrowser() {
  if (typeof window === "undefined") {
    throw new Error("storageManager touched outside the browser.");
  }
}

// Storage is namespaced per signed-in user so accounts sharing a browser
// never see each other's chats. No scope set = nothing is read or written.
let scope = "";

export function setStorageScope(userKey: string): void {
  scope = userKey;
  try {
    // Drop pre-namespacing data: its owner is unknown.
    window.localStorage.removeItem(CONFIG.SESSIONS_STORAGE_KEY);
    window.localStorage.removeItem(CONFIG.ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
}

const scopedKey = (base: string) => `${base}:${scope}`;

function isValidSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<ChatSession>;
  const validBoundary =
    s.subjectBoundaryIndex === undefined ||
    (typeof s.subjectBoundaryIndex === "number" &&
      Number.isInteger(s.subjectBoundaryIndex) &&
      s.subjectBoundaryIndex >= 0);

  return (
    typeof s.id === "string" &&
    (s.subjectId === undefined || typeof s.subjectId === "string") &&
    typeof s.subject === "string" &&
    typeof s.title === "string" &&
    Array.isArray(s.messages) &&
    typeof s.createdAt === "number" &&
    typeof s.updatedAt === "number" &&
    validBoundary &&
    s.messages.every(
      (m) =>
        m &&
        typeof m === "object" &&
        typeof (m as ChatMessage).id === "string" &&
        ["user", "assistant", "system"].includes((m as ChatMessage).role) &&
        typeof (m as ChatMessage).content === "string" &&
        typeof (m as ChatMessage).createdAt === "number"
    )
  );
}

function readAllSessions(): ChatSession[] {
  assertBrowser();
  if (!scope) return [];
  try {
    const raw = window.localStorage.getItem(scopedKey(CONFIG.SESSIONS_STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidSession) : [];
  } catch {
    return [];
  }
}

function writeAllSessions(sessions: ChatSession[]): void {
  assertBrowser();
  if (!scope) return;
  const trimmed = [...sessions]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, CONFIG.MAX_STORED_CHATS);
  try {
    window.localStorage.setItem(
      scopedKey(CONFIG.SESSIONS_STORAGE_KEY),
      JSON.stringify(trimmed)
    );
  } catch {
    if (trimmed.length > 1) {
      const half = trimmed
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, Math.ceil(trimmed.length / 2));
      try {
        window.localStorage.setItem(
          scopedKey(CONFIG.SESSIONS_STORAGE_KEY),
          JSON.stringify(half)
        );
      } catch {
        /* UI still works for the current in-memory session */
      }
    }
  }
}

export function listSessions(): ChatSession[] {
  return readAllSessions().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getSession(sessionId: string): ChatSession | null {
  return readAllSessions().find((s) => s.id === sessionId) ?? null;
}

export function getLatestSessionForSubject(
  subjectId?: string,
  subjectName?: string
): ChatSession | null {
  const sessions = listSessions();
  if (subjectId) {
    const byId = sessions.find((s) => s.subjectId === subjectId);
    if (byId) return byId;
  }
  if (subjectName) {
    return sessions.find((s) => s.subject === subjectName && !s.subjectId) ?? null;
  }
  return null;
}

export function createSession(subject: string, subjectId?: string): ChatSession {
  const session: ChatSession = {
    id: crypto.randomUUID(),
    subjectId,
    subject,
    title: "New chat",
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const all = readAllSessions();
  all.push(session);
  writeAllSessions(all);
  setActiveSessionId(session.id);
  return session;
}

export function saveSession(session: ChatSession): void {
  const all = readAllSessions();
  const idx = all.findIndex((s) => s.id === session.id);
  const updated = { ...session, updatedAt: Date.now() };
  if (idx === -1) all.push(updated);
  else all[idx] = updated;
  writeAllSessions(all);
}

export function appendMessage(
  sessionId: string,
  message: ChatMessage
): ChatSession | null {
  const session = getSession(sessionId);
  if (!session) return null;
  session.messages.push(message);
  if (session.title === "New chat" && message.role === "user") {
    session.title = message.content.slice(0, 60);
  }
  saveSession(session);
  return session;
}

export function setActiveSessionId(sessionId: string): void {
  assertBrowser();
  if (!scope) return;
  try {
    window.localStorage.setItem(
      scopedKey(CONFIG.ACTIVE_SESSION_STORAGE_KEY),
      sessionId
    );
  } catch {
    /* quota or blocked storage: keep the in-memory session */
  }
}

export function getActiveSessionId(): string | null {
  if (typeof window === "undefined" || !scope) return null;
  try {
    return window.localStorage.getItem(
      scopedKey(CONFIG.ACTIVE_SESSION_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export function getSlidingWindow(session: ChatSession): ChatMessage[] {
  const startIdx = Math.max(0, session.subjectBoundaryIndex ?? 0);
  const scoped = session.messages.slice(startIdx);
  return scoped.slice(-CONFIG.SLIDING_WINDOW_MESSAGES);
}

export function getSlidingWindowSummary(session: ChatSession): string {
  return getSlidingWindow(session)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n");
}

export function detectSubjectSwitch(
  session: ChatSession | null,
  newSubject: string,
  newSubjectId?: string
): boolean {
  if (!session || session.messages.length === 0) return false;
  if (newSubjectId && session.subjectId) {
    return session.subjectId !== newSubjectId;
  }
  return session.subject !== newSubject;
}

export function clearAllData(): void {
  assertBrowser();
  try {
    window.localStorage.removeItem(scopedKey(CONFIG.SESSIONS_STORAGE_KEY));
    window.localStorage.removeItem(scopedKey(CONFIG.ACTIVE_SESSION_STORAGE_KEY));
    window.localStorage.removeItem("kk_groq_api_key");
  } catch {
    /* storage blocked */
  }
}

export function markSubjectBoundary(
  session: ChatSession,
  newSubject: string,
  newSubjectId?: string
): ChatSession {
  const updated: ChatSession = {
    ...session,
    subjectId: newSubjectId ?? session.subjectId,
    subject: newSubject,
    subjectBoundaryIndex: session.messages.length,
  };
  saveSession(updated);
  return updated;
}

export function deleteSession(sessionId: string): void {
  const all = readAllSessions().filter((s) => s.id !== sessionId);
  writeAllSessions(all);
}
