import type { ExamType } from "./subjects";

export interface IChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  sources?: ICitedSource[];
  isStreaming?: boolean;
}

export interface ICitedSource {
  questionId: string;
  body: string;
  year: number;
  examType: ExamType;
}

export interface ISuggestedQuestion {
  id: string;
  text: string;
}

export type Role = "user" | "assistant" | "system";

export interface RetrievedChunk {
  text: string;
  subject: string;
  page: number;
  score?: number;
}

export type RouterDecision = "SEARCH" | "DIRECT" | "CLARIFY";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  citations?: Pick<RetrievedChunk, "subject" | "page">[];
  sources?: ICitedSource[];
  isDirectFallback?: boolean;
  fallbackReason?:
    | "router_failed"
    | "retrieval_timeout"
    | "retrieval_error"
    | "retrieval_empty";
  isStreaming?: boolean;
  routerPath?: RouterDecision;
  ragUsed?: boolean;
  searchQuery?: string;
}

export interface ChatSession {
  id: string;
  subjectId?: string;
  subject: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  subjectBoundaryIndex?: number;
}

export interface SubjectOption {
  id: string;
  name: string;
  code?: string;
}

export const CONFIG = {
  SLIDING_WINDOW_MESSAGES: 8,
  MAX_PROMPT_CHARS: 2000,
  MAX_STREAM_BYTES: 1_000_000,
  MAX_STORED_CHATS: 20,
  SESSIONS_STORAGE_KEY: "kk_chat_sessions",
  ACTIVE_SESSION_STORAGE_KEY: "kk_active_session_id",
  CHAT_API_PATH: "/api/chat",
} as const;