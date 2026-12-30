"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { AlertTriangle, Sparkles } from "lucide-react";
import type { ChatMessage } from "@/lib/types/chat";
import { splitStreamBuffer } from "@/lib/streamBuffer";
import { isSafeUrl } from "@/lib/sanitize";
import { cn, EXAM_TYPE_LABELS } from "@/lib/utils";
import { MermaidBlock } from "@/components/chat/MermaidBlock";

interface MessageBubbleProps {
  message: ChatMessage;
}

function fallbackText(reason: ChatMessage["fallbackReason"]): string {
  switch (reason) {
    case "router_failed":
      return "Couldn't reach the routing step — answered from general knowledge instead of your course notes.";
    case "retrieval_timeout":
      return "Course notes took too long to load — answered from general knowledge.";
    case "retrieval_error":
      return "Couldn't load course notes right now — answered from general knowledge.";
    case "retrieval_empty":
      return "No matching course-note context was found — answered from general knowledge.";
    default:
      return "Answered from general knowledge, not your course notes.";
  }
}

const MD_COMPONENTS: React.ComponentProps<typeof ReactMarkdown>["components"] = {
  p: ({ children }) => (
    <p className="mb-2 text-sm leading-relaxed last:mb-0">{children}</p>
  ),
  h1: ({ children }) => (
    <p className="mb-1.5 mt-3 text-base font-bold text-foreground">
      {children}
    </p>
  ),
  h2: ({ children }) => (
    <p className="mb-1 mt-3 text-sm font-bold text-foreground">{children}</p>
  ),
  h3: ({ children }) => (
    <p className="mb-1 mt-2 text-sm font-semibold text-foreground">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="mb-2 list-disc space-y-1 pl-4">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-2 list-decimal space-y-1 pl-4">{children}</ol>
  ),
  li: ({ children }) => <li className="text-sm">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-primary/50 pl-3 text-sm text-muted-foreground">
      {children}
    </blockquote>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  hr: () => <hr className="my-2 border-border" />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  code: ({ className, children, ref, ...props }) => {
    const lang = /language-([\w-]+)/.exec(className || "")?.[1];
    const text = String(children).replace(/\n$/, "");
    if (lang === "mermaid") {
      return <MermaidBlock code={text} />;
    }
    const isBlock = !!className?.includes("language-") || text.includes("\n");
    return isBlock ? (
      <code
        className="block overflow-x-auto rounded bg-background/60 px-3 py-2 font-mono text-xs"
        {...props}
      >
        {text}
      </code>
    ) : (
      <code
        className="rounded bg-background/60 px-1 py-0.5 font-mono text-xs"
        {...props}
      >
        {text}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="mb-2 mt-1 overflow-x-auto rounded bg-background/60 p-2">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="mb-2 overflow-x-auto rounded border border-border/50">
      <table className="w-full text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-background/40 font-semibold">{children}</thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-border/50">{children}</tbody>
  ),
  tr: ({ children }) => <tr>{children}</tr>,
  th: ({ children }) => (
    <th className="px-2 py-1.5 text-left font-mono text-[10px] uppercase">
      {children}
    </th>
  ),
  td: ({ children }) => <td className="px-2 py-1.5">{children}</td>,
  img: ({ alt }) => (
    <span className="italic text-muted-foreground">
      [image omitted{alt ? `: ${alt}` : ""}]
    </span>
  ),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  a: ({ href, children, ref, ...props }) => {
    const safeHref = isSafeUrl(href) ? href : undefined;
    const isExternal = safeHref ? /^https?:/i.test(safeHref) : false;
    return (
      <a
        {...props}
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer nofollow" : undefined}
        className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
        title={
          safeHref
            ? safeHref
            : "Link removed (unsafe or missing URL)"
        }
      >
        {children}
      </a>
    );
  },
};

export function MessageBubble({ message }: MessageBubbleProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-lg bg-primary px-4 py-2.5 text-sm text-primary-foreground">
          {message.content}
        </div>
      </div>
    );
  }

  const { renderable, pending } = message.isStreaming
    ? splitStreamBuffer(message.content)
    : { renderable: message.content, pending: "" };

  return (
    <div className="flex items-start gap-3">
      {/* AI avatar matching kiitkatalogv2 */}
      <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary">
        <Sparkles className="size-3.5 text-primary-foreground" />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div
          className={cn(
            "rounded-lg border border-border bg-muted px-4 py-3 text-foreground"
          )}
        >
          {message.routerPath && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              {message.ragUsed ? (
                <span className="inline-flex items-center gap-1 rounded-sm border border-[var(--accent-border)] bg-accent px-2 py-0.5 font-medium text-accent-foreground">
                  <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                  RAG Active
                </span>
              ) : message.isDirectFallback ? (
                <span className="inline-flex items-center gap-1 rounded-sm border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
                  <AlertTriangle className="size-3" />
                  RAG Fallback
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-sm border border-border bg-background px-2 py-0.5 font-medium text-muted-foreground">
                  Direct (No RAG)
                </span>
              )}

              <span className="rounded-sm border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                Path: {message.routerPath}
                {message.searchQuery ? ` → "${message.searchQuery}"` : ""}
              </span>
            </div>
          )}

          {message.isDirectFallback && (
            <div className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              {fallbackText(message.fallbackReason)}
            </div>
          )}

          {/* react-markdown v10 omits rehype-raw by default, so raw HTML is not parsed as DOM.
              Passing raw markdown directly preserves >, math comparisons (<, >), and code blocks.
              trust: false + maxExpand/maxSize prevent KaTeX link injection and macro DoS. */}
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[
              [
                rehypeKatex,
                {
                  throwOnError: false,
                  strict: false,
                  trust: false,
                  maxExpand: 1000,
                  maxSize: 10,
                },
              ],
            ]}
            components={MD_COMPONENTS}
          >
            {renderable}
          </ReactMarkdown>

          {pending && (
            <span className="whitespace-pre-wrap font-mono text-xs text-muted-foreground">
              {pending}
            </span>
          )}
          {message.isStreaming && (
            <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-primary align-middle" />
          )}
        </div>

        {/* kiitkatalogv2 PYQ cited sources */}
        {message.sources && message.sources.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Referenced from
            </p>
            {message.sources.map((src) => (
              <div
                key={src.questionId}
                className="rounded-md border border-border bg-card px-3 py-2"
              >
                <div className="mb-1 flex items-center gap-1.5">
                  <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium leading-none text-foreground">
                    {EXAM_TYPE_LABELS[src.examType] ?? src.examType}
                  </span>
                  <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                    {src.year}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {src.body}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Legacy chunk citations */}
        {message.citations && message.citations.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {message.citations.map((c, i) => (
              <span
                key={i}
                className="rounded-sm border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {c.subject}, p.{c.page}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
