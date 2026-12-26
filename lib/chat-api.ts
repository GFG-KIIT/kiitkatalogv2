import {
  CONFIG,
  type ChatMessage,
  type ICitedSource,
  type RetrievedChunk,
  type RouterDecision,
} from "@/lib/types/chat";

export class ChatApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ChatApiError";
  }
}

export interface StreamChatMetadata {
  sources?: ICitedSource[];
  citations?: Pick<RetrievedChunk, "subject" | "page">[];
  routerPath?: RouterDecision;
  ragUsed?: boolean;
  isDirectFallback?: boolean;
  fallbackReason?: ChatMessage["fallbackReason"];
  searchQuery?: string;
}

export interface StreamChatResult {
  text: string;
  metadata: StreamChatMetadata;
}

interface StreamChatParams {
  subjectId?: string;
  subject: string;
  messages: ChatMessage[];
  signal: AbortSignal;
  onToken: (text: string, metadata: StreamChatMetadata) => void;
}

interface ParsedSseRecord {
  delta: string | null;
  metadata?: Partial<StreamChatMetadata>;
}

function parseSsePayload(payload: string): ParsedSseRecord {
  if (payload === "[DONE]") return { delta: null };
  try {
    const data = JSON.parse(payload) as {
      delta?: string;
      content?: string;
      choices?: Array<{ delta?: { content?: string } }>;
      sources?: ICitedSource[];
      citations?: Pick<RetrievedChunk, "subject" | "page">[];
      routerPath?: RouterDecision;
      ragUsed?: boolean;
      isDirectFallback?: boolean;
      fallbackReason?: ChatMessage["fallbackReason"];
      searchQuery?: string;
    };
    const delta =
      data.delta ?? data.content ?? data.choices?.[0]?.delta?.content ?? "";
    const metadata: Partial<StreamChatMetadata> = {};
    if (Array.isArray(data.sources)) metadata.sources = data.sources;
    if (Array.isArray(data.citations)) metadata.citations = data.citations;
    if (data.routerPath) metadata.routerPath = data.routerPath;
    if (typeof data.ragUsed === "boolean") metadata.ragUsed = data.ragUsed;
    if (typeof data.isDirectFallback === "boolean")
      metadata.isDirectFallback = data.isDirectFallback;
    if (data.fallbackReason) metadata.fallbackReason = data.fallbackReason;
    if (typeof data.searchQuery === "string")
      metadata.searchQuery = data.searchQuery;
    return { delta, metadata };
  } catch {
    return { delta: payload };
  }
}

/**
 * Calls KIITKatalog's same-origin /api/chat route; provider keys remain server-side.
 * Sends `subjectId` (MongoDB Subject _id when available) + `subject` + sliding-window `messages`.
 */
export async function streamChat({
  subjectId,
  subject,
  messages,
  signal,
  onToken,
}: StreamChatParams): Promise<StreamChatResult> {
  const response = await fetch(CONFIG.CHAT_API_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({
      ...(subjectId ? { subjectId } : {}),
      subject,
      messages: messages.map(({ role, content }) => ({ role, content })),
    }),
    signal,
  });

  if (!response.ok) {
    throw new ChatApiError(
      "The AI service could not complete this request.",
      response.status
    );
  }
  const reader = response.body?.getReader();
  if (!reader) {
    throw new ChatApiError(
      "The AI service returned an empty response.",
      response.status
    );
  }

  const decoder = new TextDecoder();
  const isSse =
    response.headers.get("content-type")?.includes("text/event-stream") ?? false;
  let text = "";
  let buffer = "";
  let receivedBytes = 0;
  const metadata: StreamChatMetadata = {};

  const mergeMetadata = (incoming?: Partial<StreamChatMetadata>) => {
    if (!incoming) return;
    if (incoming.sources) metadata.sources = incoming.sources;
    if (incoming.citations) metadata.citations = incoming.citations;
    if (incoming.routerPath) metadata.routerPath = incoming.routerPath;
    if (typeof incoming.ragUsed === "boolean")
      metadata.ragUsed = incoming.ragUsed;
    if (typeof incoming.isDirectFallback === "boolean")
      metadata.isDirectFallback = incoming.isDirectFallback;
    if (incoming.fallbackReason)
      metadata.fallbackReason = incoming.fallbackReason;
    if (incoming.searchQuery) metadata.searchQuery = incoming.searchQuery;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedBytes += value.byteLength;
      if (receivedBytes > CONFIG.MAX_STREAM_BYTES) {
        await reader.cancel();
        throw new ChatApiError(
          "The AI response was too large to display safely.",
          413
        );
      }
      buffer += decoder.decode(value, { stream: true });
      if (!isSse) {
        text += buffer;
        buffer = "";
        onToken(text, metadata);
        continue;
      }
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const parsed = parseSsePayload(line.slice(5).trim());
        mergeMetadata(parsed.metadata);
        if (parsed.delta === null) continue;
        text += parsed.delta;
        onToken(text, metadata);
      }
    }
    if (isSse && buffer.startsWith("data:")) {
      const parsed = parseSsePayload(buffer.slice(5).trim());
      mergeMetadata(parsed.metadata);
      if (parsed.delta) {
        text += parsed.delta;
        onToken(text, metadata);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return { text, metadata };
}
