import React from "react";
import { ChevronDown } from "lucide-react";
import { CollapsibleTrigger } from "@/components/ui/shadcn/collapsible";
import { Empty, EmptyDescription } from "@/components/ui/shadcn/empty";
import { Separator } from "@/components/ui/shadcn/separator";
import { resolveRestoredChatStatus } from "@/lib/chat-lifecycle";
import type { DbChat, DbMessage } from "@/types/database";
import { DashboardDisclosure } from "./DashboardDisclosure";

export type PracticeSession = Pick<
  DbChat,
  "id" | "product_name" | "product_description" | "status" | "evaluation_outcome" |
  "score" | "created_at" | "tokens_used"
>;

export interface TranscriptData {
  chat: PracticeSession;
  messages: Pick<DbMessage, "id" | "role" | "content" | "created_at" | "total_tokens">[];
}

const outcomeLabels = { WON: "Won", LOST: "Lost", ACTIVE: "Active" };
const outcomeColors = {
  WON: "text-(--dashboard-won-text)",
  LOST: "text-(--dashboard-lost-text)",
  ACTIVE: "text-(--dashboard-active-text)",
};

export function SessionSummary({ session }: { session: PracticeSession }) {
  const outcome = resolveRestoredChatStatus(session);
  const date = new Date(session.created_at);
  return (
    <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] font-normal text-muted-foreground tabular-nums">
      <span className={`font-semibold ${outcomeColors[outcome]}`}>
        {outcomeLabels[outcome]}
      </span>
      <time dateTime={session.created_at}>
        {date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
      </time>
      <span>{session.score && session.score > 0 ? `Score ${session.score}/5` : "Unscored"}</span>
      <bdi>{session.tokens_used?.toLocaleString() ?? "—"} tokens</bdi>
    </span>
  );
}

export function SessionTranscript({ chat, messages }: TranscriptData) {
  return (
    <div className="space-y-4 px-5 py-4 sm:px-6 [overflow-wrap:anywhere]">
      <div className="space-y-1.5">
        <h3 className="font-semibold"><bdi>{chat.product_name}</bdi></h3>
        <SessionSummary session={chat} />
      </div>

      {chat.product_description && (
        <DashboardDisclosure content={
          <div className="pt-3 text-sm leading-relaxed whitespace-pre-wrap text-[var(--ink-secondary)]">
            <bdi>{chat.product_description}</bdi>
          </div>
        }>
          <CollapsibleTrigger className="t-acc-head app-focus flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-muted px-3 text-start text-sm font-medium hover:bg-[var(--surface-muted)] motion-safe:transition-colors">
            Pitch and scenario
            <ChevronDown aria-hidden size={16} strokeWidth={1.75} className="t-acc-chevron shrink-0" />
          </CollapsibleTrigger>
        </DashboardDisclosure>
      )}

      <Separator />
      {messages.length === 0 ? (
        <Empty>
          <EmptyDescription>No messages in this session.</EmptyDescription>
        </Empty>
      ) : (
        <>
          <p className="text-[13px] text-muted-foreground tabular-nums">
            <bdi>{messages.length.toLocaleString()} {messages.length === 1 ? "message" : "messages"}</bdi>
          </p>
          <ol className="space-y-5">
            {messages.map((message) => {
              const rep = message.role === "user";
              return (
                <li key={message.id} className={`flex flex-col gap-1.5 ${rep ? "items-end" : "items-start"}`}>
                  <div className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums ${rep ? "justify-end" : ""}`}>
                    <span className="font-medium text-foreground">
                      {rep ? "Sales rep" : message.role === "system" ? "System" : "AI customer"}
                    </span>
                    <time dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleString(undefined, {
                        month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                      })}
                    </time>
                    {message.total_tokens != null && <bdi>{message.total_tokens.toLocaleString()} tokens</bdi>}
                  </div>
                  <p className={`max-w-[90%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${rep
                    ? "rounded-se-sm bg-[var(--surface-ink)] text-[var(--surface-canvas)]"
                    : "rounded-ss-sm bg-muted"}`}>
                    <bdi>{message.content}</bdi>
                  </p>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
