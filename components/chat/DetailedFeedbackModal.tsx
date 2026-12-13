"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import {
  AlertCircle,
  Copy,
  Check,
  MessageSquareQuote,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { ModalTabPanels } from "@/components/ui/ModalTabPanels";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { notify } from "@/lib/toast";
import { parseFeedbackMarkdown, ParsedTurn } from "@/lib/feedback-parser";
import { cn } from "@/lib/utils";

export interface DetailedFeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  chatId: string;
  initialFeedback?: string | null;
  productName?: string;
}

// Safely parse action item strings like "**Title**: Description" into title and body
function formatActionItem(item: string) {
  const match = item.match(/^(?:\*\*([\s\S]*?)\*\*|\*([\s\S]*?)\*|([^:]+)):\s*([\s\S]*)$/);
  if (match) {
    const rawTitle = (match[1] || match[2] || match[3] || "").trim();
    const rawBody = (match[4] || "").trim();
    if (rawTitle && rawBody) {
      return { title: rawTitle.replace(/^\*+|\*+$/g, ""), body: rawBody };
    }
  }
  return { title: "", body: item };
}

// Lightweight safe markdown renderer: renders bold, italics, code without raw HTML injection
function SafeInlineMarkdown({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  return (
    <ReactMarkdown
      allowedElements={["p", "strong", "em", "code"]}
      unwrapDisallowed
      components={{
        p: ({ children }) => <span className={className}>{children}</span>,
        strong: ({ children }) => (
          <strong className="font-semibold text-[var(--ink-primary)]">{children}</strong>
        ),
        em: ({ children }) => <em className="italic text-[var(--ink-primary)]">{children}</em>,
        code: ({ children }) => (
          <code className="px-1 py-0.5 rounded bg-[var(--surface-muted)] font-mono text-xs text-[var(--ink-primary)]">
            {children}
          </code>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

export function DetailedFeedbackModal({
  isOpen,
  onClose,
  chatId,
  initialFeedback,
  productName,
}: DetailedFeedbackModalProps) {
  const [feedbackText, setFeedbackText] = useState<string>(initialFeedback || "");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab state: "moments" (turn-by-turn) vs "takeaways" (high-level action items)
  const [activeTab, setActiveTab] = useState<"moments" | "takeaways">("moments");

  // Strict single-accordion state: only ONE moment can ever be open at a time
  const [activeTurnIndex, setActiveTurnIndex] = useState<number | null>(null);
  const [copiedTurnIndex, setCopiedTurnIndex] = useState<number | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(false);

  // Sync initialFeedback if provided externally
  useEffect(() => {
    if (initialFeedback && initialFeedback.trim().length > 0) {
      setFeedbackText(initialFeedback);
      hasLoadedRef.current = true;
    }
  }, [initialFeedback]);

  // Trigger streaming fetch when modal opens if no feedback yet
  useEffect(() => {
    if (!isOpen) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
      return;
    }

    if (feedbackText.trim().length > 0) {
      return;
    }

    async function streamFeedback() {
      try {
        setIsStreaming(true);
        setError(null);

        const controller = new AbortController();
        abortControllerRef.current = controller;

        const res = await fetch(`/api/chats/${chatId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || "Failed to generate coaching feedback");
        }

        if (!res.body) {
          throw new Error("No response body received from server");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          setFeedbackText((prev) => prev + chunk);
        }

        hasLoadedRef.current = true;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Error generating feedback";
        setError(msg);
        notify.error(msg);
      } finally {
        setIsStreaming(false);
        abortControllerRef.current = null;
      }
    }

    streamFeedback();
  }, [isOpen, chatId, feedbackText]);

  // Parse structured sections from markdown text
  const parsed = useMemo(() => {
    return parseFeedbackMarkdown(feedbackText);
  }, [feedbackText]);

  // Strict single-toggle: opening a turn automatically closes any other open turn
  const toggleTurn = (index: number) => {
    setActiveTurnIndex((prev) => (prev === index ? null : index));
  };

  const handleCopyScript = (scriptText: string, turnIndex: number) => {
    navigator.clipboard.writeText(scriptText);
    setCopiedTurnIndex(turnIndex);
    setTimeout(() => {
      setCopiedTurnIndex((curr) => (curr === turnIndex ? null : curr));
    }, 2000);
  };

  const tabOptions = [
    {
      value: "moments" as const,
      label: `Moments to Review (${parsed.turns.length})`,
      shortLabel: `Moments (${parsed.turns.length})`,
      icon: (
        <MessageSquareQuote
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.75}
          absoluteStrokeWidth
        />
      ),
    },
    {
      value: "takeaways" as const,
      label: `Key Takeaways (${parsed.actionItems.length})`,
      shortLabel: `Takeaways (${parsed.actionItems.length})`,
      icon: (
        <CheckCircle2
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.75}
          absoluteStrokeWidth
        />
      ),
    },
  ];

  const showTabs = parsed.isParsed && parsed.actionItems.length > 0;

  const summaryCard = parsed.summary ? (
    <div className="rounded-[14px] p-4 sm:p-5 bg-[var(--surface-canvas)] surface-card">
      <div className="text-[11px] font-mono font-semibold tracking-[0.05em] uppercase text-[var(--ink-muted)] mb-1.5">
        Executive Summary
      </div>
      <div className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-[1.55] font-normal text-pretty">
        <SafeInlineMarkdown content={parsed.summary} />
      </div>
    </div>
  ) : null;

  const momentsContent = (
    <div className="space-y-4">
      {summaryCard}
      <div className="space-y-3">
        {parsed.turns.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--ink-muted)] font-mono">
            No specific moments flagged in this session.
          </div>
        ) : (
          parsed.turns.map((turn: ParsedTurn) => {
            const isExpanded = activeTurnIndex === turn.turnIndex;

            return (
              <div
                key={turn.turnIndex}
                data-open={isExpanded ? "true" : "false"}
                className={cn(
                  "t-acc rounded-[14px] bg-[var(--surface-canvas)] overflow-hidden transition-[border-color,box-shadow] duration-150",
                  isExpanded
                    ? "surface-card-interactive shadow-[var(--shadow-surface-hover)] border border-[var(--border-default)]"
                    : "surface-card"
                )}
              >
                {/* Turn Trigger */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleTurn(turn.turnIndex)}
                  className="w-full text-start p-3.5 sm:p-4 cursor-pointer flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)]/70 transition-colors tap-highlight-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-[11px] font-mono font-semibold tabular-nums text-[var(--ink-secondary)] bg-[var(--surface-subtle)] border border-[var(--border-subtle)] px-2 py-0.5 rounded-md shrink-0">
                      Turn {String(turn.turnIndex).padStart(2, "0")}
                    </span>
                    <p className="text-xs sm:text-sm text-[var(--ink-primary)] truncate font-medium">
                      &ldquo;<SafeInlineMarkdown content={turn.quote} />&rdquo;
                    </p>
                  </div>

                  <span
                    className="t-acc-chevron shrink-0 text-[var(--ink-muted)] ps-2 items-center justify-center"
                    aria-hidden="true"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 6.5L8 10.5L12 6.5" />
                    </svg>
                  </span>
                </button>

                {/* Animated Single-Focus Content (21-accordion) */}
                <div className="t-acc-panel">
                  <div className="t-acc-panel-inner min-h-0">
                    <div className="px-5 pb-5 pt-3.5 border-t border-[var(--border-subtle)] space-y-4 bg-[var(--surface-subtle)]/50">
                      {/* Dialogue Quote Excerpt */}
                      <div>
                        <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] mb-1.5">
                          What You Said
                        </div>
                        <div className="p-3 bg-[var(--surface-canvas)] rounded-xl border border-[var(--border-subtle)] text-xs sm:text-sm text-[var(--ink-primary)] leading-[1.55] font-normal italic text-pretty">
                          &ldquo;<SafeInlineMarkdown content={turn.quote} />&rdquo;
                        </div>
                      </div>

                      {/* Issue Identified */}
                      {turn.issue && (
                        <div>
                          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] mb-1.5">
                            Issue Identified
                          </div>
                          <div className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-[1.55] text-pretty">
                            <SafeInlineMarkdown content={turn.issue} />
                          </div>
                        </div>
                      )}

                      {/* Recommended Alternative Script */}
                      {turn.script && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                              Recommended Phrasing
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyScript(turn.script, turn.turnIndex);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                            >
                              <span
                                className="t-icon-swap"
                                data-state={
                                  copiedTurnIndex === turn.turnIndex ? "b" : "a"
                                }
                                aria-hidden="true"
                              >
                                <span className="t-icon" data-icon="a">
                                  <Copy
                                    size={14}
                                    strokeWidth={1.75}
                                    absoluteStrokeWidth
                                    className="text-[var(--ink-muted)]"
                                  />
                                </span>
                                <span className="t-icon" data-icon="b">
                                  <Check
                                    size={14}
                                    strokeWidth={2}
                                    absoluteStrokeWidth
                                    className="text-[var(--accent-text)]"
                                  />
                                </span>
                              </span>
                              <span
                                className={
                                  copiedTurnIndex === turn.turnIndex
                                    ? "text-[var(--accent-text)]"
                                    : undefined
                                }
                              >
                                {copiedTurnIndex === turn.turnIndex
                                  ? "Copied"
                                  : "Copy Phrasing"}
                              </span>
                            </button>
                          </div>
                          <div className="p-3.5 bg-[var(--surface-canvas)] rounded-xl surface-card text-xs sm:text-sm text-[var(--ink-primary)] leading-[1.55] font-normal text-pretty">
                            <SafeInlineMarkdown content={`“${turn.script}”`} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {isStreaming && (
        <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] pt-1 font-mono">
          <span
            className="t-shimmer"
            data-text="Finalizing coaching analysis…"
          >
            Finalizing coaching analysis…
          </span>
        </div>
      )}
    </div>
  );

  const takeawaysContent = (
    <div className="space-y-3.5">
      {parsed.actionItems.map((item, idx) => {
        const { title, body } = formatActionItem(item);

        return (
          <div
            key={idx}
            className="p-4 sm:p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card"
          >
            <div className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-md bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)] font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                {title ? (
                  <>
                    <h4 className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)] mb-1 text-balance">
                      {title}
                    </h4>
                    <div className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-[1.55] text-pretty">
                      <SafeInlineMarkdown content={body} />
                    </div>
                  </>
                ) : (
                  <div className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-[1.55] text-pretty">
                    <SafeInlineMarkdown content={body} />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      fixedHeight
      bodySurface="tinted"
      bodyPadding="none"
      zIndex="z-[70]"
      title="Coaching Breakdown"
      titleId="feedback-dialog-title"
      description={productName ? <bdi>{productName}</bdi> : undefined}
      closeAriaLabel="Close feedback dialog"
      headerBottom={
        showTabs ? (
          <SegmentedControl
            options={tabOptions}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Coaching breakdown sections"
            size="sm"
            className="tabular-nums [&_.t-tab]:inline-flex [&_.t-tab]:items-center [&_.t-tab]:gap-1.5 [&_.t-tab[aria-selected='true']_svg]:text-[var(--accent-text)]"
          />
        ) : undefined
      }
      footerStart={<span>Based on conversation transcript</span>}
      footer={
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {error ? (
        <div className="h-full overflow-y-auto overscroll-contain modal-scroll px-5 py-5 sm:px-6 sm:py-6 flex flex-col items-center justify-center text-center">
          <AlertCircle
            className="w-7 h-7 text-[var(--accent-text)] mb-2"
            strokeWidth={1.75}
            absoluteStrokeWidth
          />
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            Coaching Feedback Unavailable
          </p>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 max-w-sm text-pretty">
            {error}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              setFeedbackText("");
              setError(null);
            }}
          >
            Try Again
          </Button>
        </div>
      ) : feedbackText.length === 0 && isStreaming ? (
        <div className="h-full flex flex-col items-center justify-center px-5 sm:px-6">
          <Loader
            size="md"
            variant="scan"
            label="Analyzing transcript and coaching moments…"
          />
        </div>
      ) : showTabs ? (
        <ModalTabPanels
          activeTab={activeTab}
          tabs={[
            { value: "moments", content: momentsContent },
            { value: "takeaways", content: takeawaysContent },
          ]}
        />
      ) : parsed.isParsed ? (
        <div className="h-full overflow-y-auto overscroll-contain modal-scroll px-5 py-5 sm:px-6 sm:py-6">
          {momentsContent}
        </div>
      ) : (
        /* Fallback while receiving initial stream */
        <div className="h-full overflow-y-auto overscroll-contain modal-scroll px-5 py-5 sm:px-6 sm:py-6 text-sm leading-relaxed space-y-4">
          <ReactMarkdown
            allowedElements={["h3", "p", "ul", "li", "strong", "em", "code"]}
            unwrapDisallowed
            components={{
              h3: ({ children }) => (
                <h3 className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] border-b border-[var(--border-subtle)] pb-1 mt-4 first:mt-0">
                  {children}
                </h3>
              ),
              p: ({ children }) => (
                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-[1.55] mb-2 text-pretty">
                  {children}
                </p>
              ),
              ul: ({ children }) => (
                <ul className="space-y-1.5 my-2 list-none ps-0">{children}</ul>
              ),
              li: ({ children }) => (
                <li className="text-xs sm:text-sm text-[var(--ink-secondary)] bg-[var(--surface-canvas)] surface-card rounded-xl p-3 my-1 leading-[1.55]">
                  {children}
                </li>
              ),
            }}
          >
            {feedbackText}
          </ReactMarkdown>

          {isStreaming && (
            <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] pt-1 font-mono">
              <span className="t-shimmer" data-text="Generating analysis…">
                Generating analysis…
              </span>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
