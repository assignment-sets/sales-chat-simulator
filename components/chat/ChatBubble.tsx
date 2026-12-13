import React from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Loader } from "@/components/ui/Loader";

export interface ChatBubbleProps {
  role: "user" | "assistant" | "system";
  content: string;
  createdAt?: string;
  isStreaming?: boolean;
}

function formatTime(isoString?: string) {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function sanitizeBubbleContent(raw: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();

  // If content was saved as a JSON object containing messages or message
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) &&
    (trimmed.includes('"messages"') || trimmed.includes('"message"'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        return parsed.messages.map((m: unknown) => String(m).trim()).join("\n\n");
      }
      if (typeof parsed.message === "string") {
        return parsed.message;
      }
    } catch {
      // Not strict JSON, fallback to regex extraction
      const match = trimmed.match(/"messages?"\s*:\s*\[?\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
      if (match && match[1]) {
        return match[1].replace(/\\"/g, '"');
      }
    }
  }

  return raw;
}

export function ChatBubble({ role, content, createdAt, isStreaming }: ChatBubbleProps) {
  const isUser = role === "user";
  const formattedTime = formatTime(createdAt);
  const displayContent = isUser ? content : sanitizeBubbleContent(content);

  return (
    <div
      className={`flex items-start gap-2.5 my-3 ${
        isUser ? "flex-row-reverse" : "flex-row"
      }`}
    >
      <Avatar
        name={isUser ? "You" : "Prospect"}
        size="sm"
        className={
          isUser
            ? "bg-[var(--surface-ink)] text-[var(--surface-canvas)] border-[var(--surface-ink)]"
            : "bg-[var(--surface-muted)] text-[var(--ink-primary)] border-[var(--border-subtle)]"
        }
      />

      <div
        className={`max-w-[min(85%,62ch)] sm:max-w-[min(72%,62ch)] flex flex-col min-w-0 ${
          isUser ? "items-end" : "items-start"
        }`}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)] mb-1 px-1 tabular-nums">
          <span>{isUser ? "You" : "Prospect"}</span>
          {formattedTime && (
            <>
              <span aria-hidden="true" className="text-[var(--border-default)]">
                ·
              </span>
              <span className="font-normal">{formattedTime}</span>
            </>
          )}
        </div>

        <div
          className={`px-3.5 py-2 sm:px-4 sm:py-2.5 text-sm leading-[1.55] text-pretty whitespace-pre-wrap break-words ${
            isUser
              ? "bg-[var(--surface-ink)] text-[var(--surface-canvas)] rounded-2xl rounded-se-xs"
              : "bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-subtle)] rounded-2xl rounded-ss-xs"
          }`}
        >
          {isStreaming && !displayContent ? (
            <div className="py-1 px-0.5">
              <Loader
                size="sm"
                variant="scan"
                tone="ink"
                srLabel="Prospect is responding"
              />
            </div>
          ) : (
            <>
              {displayContent}
              {isStreaming && (
                <span className="inline-block w-1.5 h-3.5 ms-1 bg-[var(--ink-primary)] animate-pulse align-middle" />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
