"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatMessageList, MessageItem } from "@/components/chat/ChatMessageList";
import { ChatInput } from "@/components/chat/ChatInput";
import { Loader } from "@/components/ui/Loader";
import { TextSwap } from "@/components/public/transitions";
import { PlanTier } from "@/lib/plans";
import { notify } from "@/lib/toast";

export interface ChatRoomProps {
  chat: {
    id: string;
    product_name: string;
    product_description: string;
    status: string;
    score?: number | null;
    evaluation_outcome?: string | null;
    ai_feedback?: string | null;
  };
  initialMessages: MessageItem[];
  initialHasMore?: boolean;
  planTier?: PlanTier;
}

export function ChatRoom({
  chat,
  initialMessages,
  initialHasMore = false,
  planTier = "starter",
}: ChatRoomProps) {
  const [messages, setMessages] = useState<MessageItem[]>(initialMessages);
  const [isProspectTyping, setIsProspectTyping] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);

  // Simulation Evaluation & Status State
  const [productName, setProductName] = useState(chat.product_name);
  const [productDescription, setProductDescription] = useState(chat.product_description);
  const [status, setStatus] = useState<string>(chat.status || "ACTIVE");
  const [evaluationOutcome, setEvaluationOutcome] = useState<string>(
    chat.evaluation_outcome ||
      (chat.status === "WON" ? "deal_won" : chat.status === "LOST" ? "deal_lost" : "in_progress")
  );
  const [score, setScore] = useState<number | null>(chat.score ?? null);
  const [isResuming, setIsResuming] = useState(false);
  const [seededDraft, setSeededDraft] = useState<string | undefined>(undefined);

  const handleSelectStarter = useCallback((starter: string) => {
    setSeededDraft(starter);
  }, []);

  const isArchived = status === "ARCHIVED";
  const isConcluded =
    status === "WON" ||
    status === "LOST" ||
    evaluationOutcome === "deal_won" ||
    evaluationOutcome === "deal_lost";

  // Tasteful confetti burst helper on deal won
  const triggerCelebration = useCallback(() => {
    try {
      import("canvas-confetti").then((confettiModule) => {
        const confetti = confettiModule.default;
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.7 },
          colors: ["#10b981", "#34d399", "#059669", "#6ee7b7", "#1e293b"],
          disableForReducedMotion: true,
        });
      });
    } catch (err) {
      console.warn("Could not trigger celebration confetti:", err);
    }
  }, []);

  // Turn management & typing cadence references
  const emptySettleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const typingTimeoutRefs = useRef<NodeJS.Timeout[]>([]);
  const pendingBubblesRef = useRef<MessageItem[]>([]);
  const isReplyInFlightRef = useRef(false);
  const replyAbortRef = useRef<AbortController | null>(null);
  const draftTextRef = useRef<string>("");
  const pendingEvaluationRef = useRef<{ outcome: string; score: number; confidence: number } | null>(null);

  // Clean up all pending timers on unmount
  useEffect(() => {
    return () => {
      if (emptySettleTimerRef.current) clearTimeout(emptySettleTimerRef.current);
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      typingTimeoutRefs.current.forEach((t) => clearTimeout(t));
      // Stop paying for a reply nobody will see when the user navigates away.
      replyAbortRef.current?.abort();
    };
  }, []);

  // Flush any remaining unrevealed bubbles immediately (e.g. on user interruption)
  const flushPendingBubbles = useCallback(() => {
    typingTimeoutRefs.current.forEach((t) => clearTimeout(t));
    typingTimeoutRefs.current = [];

    if (pendingBubblesRef.current.length > 0) {
      setMessages((prev) => [...prev, ...pendingBubblesRef.current]);
      pendingBubblesRef.current = [];
    }
    setIsProspectTyping(false);

    if (
      pendingEvaluationRef.current &&
      (pendingEvaluationRef.current.outcome === "deal_won" ||
        pendingEvaluationRef.current.outcome === "deal_lost")
    ) {
      const evalOutcome = pendingEvaluationRef.current.outcome;
      const isDealWon = evalOutcome === "deal_won";
      setStatus(isDealWon ? "WON" : "LOST");
      setEvaluationOutcome(evalOutcome);
      if (typeof pendingEvaluationRef.current.score === "number") {
        setScore(pendingEvaluationRef.current.score);
      }
      if (isDealWon) {
        setTimeout(() => triggerCelebration(), 200);
      }
      pendingEvaluationRef.current = null;
    }
  }, [triggerCelebration]);

  // Load older messages for reverse infinite scroll
  const handleLoadOlder = async () => {
    if (isLoadingOlder || !hasMore || messages.length === 0) return;

    const oldestMessage = messages[0];
    if (!oldestMessage.created_at) return;

    try {
      setIsLoadingOlder(true);
      const res = await fetch(
        `/api/chats/${chat.id}/messages?before=${encodeURIComponent(
          oldestMessage.created_at
        )}&limit=50`
      );

      if (!res.ok) {
        throw new Error("Failed to load older messages");
      }

      const data = await res.json();
      const olderMessages: MessageItem[] = data.messages || [];

      if (olderMessages.length > 0) {
        setMessages((prev) => [...olderMessages, ...prev]);
      }
      setHasMore(data.hasMore);
    } catch (err) {
      console.error("Failed to load older messages:", err);
      notify.error("Could not load older messages");
    } finally {
      setIsLoadingOlder(false);
    }
  };

  // Sequentially reveal AI response bubbles with realistic human typing pauses
  const scheduleStaggeredBubbles = useCallback(
    (
      bubbles: MessageItem[],
      evaluation?: { outcome: string; score: number; confidence: number } | null
    ) => {
      typingTimeoutRefs.current.forEach((t) => clearTimeout(t));
      typingTimeoutRefs.current = [];
      pendingBubblesRef.current = [...bubbles];
      pendingEvaluationRef.current = evaluation || null;

      let accumulatedDelay = 800; // Initial delay to simulate reading & starting to type

      bubbles.forEach((bubble, index) => {
        const isLast = index === bubbles.length - 1;

        const timeout = setTimeout(() => {
          setMessages((prev) => [...prev, bubble]);
          pendingBubblesRef.current = pendingBubblesRef.current.filter((b) => b !== bubble);

          if (isLast) {
            setIsProspectTyping(false);

            // Once the final prospect bubble has appeared, trigger conclusion if decided
            if (
              evaluation &&
              (evaluation.outcome === "deal_won" || evaluation.outcome === "deal_lost")
            ) {
              const isDealWon = evaluation.outcome === "deal_won";
              setStatus(isDealWon ? "WON" : "LOST");
              setEvaluationOutcome(evaluation.outcome);
              if (typeof evaluation.score === "number") {
                setScore(evaluation.score);
              }
              if (isDealWon) {
                // Short 200ms delay so user can read the closing message first
                setTimeout(() => {
                  triggerCelebration();
                }, 200);
              }
              pendingEvaluationRef.current = null;
            }
          }
        }, accumulatedDelay);

        typingTimeoutRefs.current.push(timeout);

        // Subsequent bubbles appear after realistic typing pause (~950ms)
        accumulatedDelay += 950;
      });
    },
    [triggerCelebration]
  );

  // Trigger AI prospect turn generation
  const triggerProspectTurn = useCallback(async () => {
    if (emptySettleTimerRef.current) {
      clearTimeout(emptySettleTimerRef.current);
      emptySettleTimerRef.current = null;
    }
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    if (isReplyInFlightRef.current) return;

    const controller = new AbortController();

    try {
      isReplyInFlightRef.current = true;
      replyAbortRef.current = controller;
      setIsProspectTyping(true);

      const res = await fetch(`/api/chats/${chat.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to generate prospect reply");
      }

      const data = await res.json();
      const newBubbles: MessageItem[] = data.messages || [];
      const evaluation = data.evaluation;

      if (evaluation) {
        console.log(
          `[Simulation] Turn evaluation received: ${evaluation.outcome} | score=${evaluation.score}/5`
        );
      }

      if (newBubbles.length === 0) {
        setIsProspectTyping(false);
        return;
      }

      scheduleStaggeredBubbles(newBubbles, evaluation);
    } catch (err) {
      // The component unmounted or a newer turn superseded this one. The
      // request was deliberately cancelled, so stay quiet.
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }

      console.error("Prospect reply error:", err);
      setIsProspectTyping(false);
      notify.error(err instanceof Error ? err.message : "Failed to receive buyer response");
    } finally {
      if (replyAbortRef.current === controller) {
        replyAbortRef.current = null;
      }
      isReplyInFlightRef.current = false;
    }
  }, [chat.id, scheduleStaggeredBubbles]);

  // Start 3-second empty settlement timer
  const startEmptySettleTimer = useCallback(() => {
    if (emptySettleTimerRef.current) {
      clearTimeout(emptySettleTimerRef.current);
    }
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    emptySettleTimerRef.current = setTimeout(() => {
      triggerProspectTurn();
    }, 3000);
  }, [triggerProspectTurn]);

  // Handle draft change from input (detects active composition vs empty box)
  const handleDraftChange = useCallback((text: string) => {
    draftTextRef.current = text;
    const isDirty = text.trim().length > 0;
    setIsComposing(isDirty);

    // Only adjust turn timers if the last message in chat is an unreplied user message
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role !== "user" || isProspectTyping) {
      return;
    }

    if (isDirty) {
      // User is typing follow-up: CANCEL 3-second empty settle timer
      if (emptySettleTimerRef.current) {
        clearTimeout(emptySettleTimerRef.current);
        emptySettleTimerRef.current = null;
      }

      // Reset 15-second inactivity fallback on each keystroke
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = setTimeout(() => {
        triggerProspectTurn();
      }, 15000);
    } else {
      // Draft was cleared back to empty: reset 15s timer, start 3s empty timer
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
      if (!emptySettleTimerRef.current) {
        emptySettleTimerRef.current = setTimeout(() => {
          triggerProspectTurn();
        }, 3000);
      }
    }
  }, [messages, isProspectTyping, triggerProspectTurn]);

  // Resume or unarchive simulation (restores WON/LOST if concluded, ACTIVE otherwise)
  const handleResume = useCallback(async () => {
    try {
      setIsResuming(true);
      const action = isConcluded ? "unarchive" : "resume";
      const res = await fetch(`/api/chats/${chat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to ${action} simulation`);
      }
      const json = await res.json();
      const restoredStatus = json.chat?.status || "ACTIVE";
      setStatus(restoredStatus);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("chat:status-change", {
            detail: { chatId: chat.id, status: restoredStatus },
          })
        );
      }
      notify.success(isConcluded ? "Simulation unarchived" : "Simulation resumed");
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to update simulation");
    } finally {
      setIsResuming(false);
    }
  }, [chat.id, isConcluded]);

  // Handle salesperson sending messages
  const handleSendMessage = async (content: string) => {
    if (isConcluded) return;
    if (isArchived) {
      notify.error("Cannot send messages to an archived chat. Resume the chat to continue.");
      return;
    }

    // 1. Settle any unrevealed bubbles in progress
    flushPendingBubbles();

    // 2. Clear any active inactivity timer
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    // 3. Optimistic instant user message append
    const userMsg: MessageItem = {
      role: "user",
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

    // 4. Reset draft state
    draftTextRef.current = "";
    setIsComposing(false);
    setSeededDraft(undefined);

    // 5. Atomically persist to DB in background
    fetch(`/api/chats/${chat.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Failed to save message");
        }
      })
      .catch((err) => {
        console.error("Failed to persist user message:", err);
        notify.error("Could not save message");
      });

    // 6. Start 3-second empty settlement timer
    startEmptySettleTimer();
  };

  // Determine subtle turn status clue for UI
  const lastMessage = messages[messages.length - 1];
  const hasUnrepliedUserMessage = lastMessage?.role === "user";

  let turnStatusHint: React.ReactNode = null;
  if (isArchived) {
    turnStatusHint = (
      <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] font-medium">
        <span>
          {isConcluded
            ? "Simulation is concluded and archived."
            : "Simulation is archived."}
        </span>
        <button
          type="button"
          onClick={handleResume}
          disabled={isResuming}
          className="text-[var(--ink-primary)] font-semibold underline underline-offset-2 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] cursor-pointer transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {isResuming ? (
            <>
              <span>{isConcluded ? "Unarchiving…" : "Resuming…"}</span>
              <Loader size="sm" tone="current" decorative />
            </>
          ) : isConcluded ? (
            "Unarchive"
          ) : (
            "Resume practice"
          )}
        </button>
      </div>
    );
  } else if (hasUnrepliedUserMessage && !isProspectTyping) {
    turnStatusHint = (
      <>
        <TextSwap
          text={
            isComposing
              ? "Composing follow-up… (AI reply paused)"
              : "Waiting for prospect response…"
          }
          className={
            isComposing
              ? "text-[var(--ink-secondary)] font-medium"
              : "text-[var(--ink-muted)]"
          }
        />
        <button
          type="button"
          onClick={() => triggerProspectTurn()}
          className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-2 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] cursor-pointer transition-colors"
        >
          Reply now
        </button>
      </>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col h-full overflow-hidden bg-[var(--surface-canvas)] min-h-0">
      {/* 1. Single Unified Fixed Header */}
      <ChatHeader
        chatId={chat.id}
        productName={productName}
        productDescription={productDescription}
        messageCount={messages.length}
        planTier={planTier}
        status={status}
        isConcluded={isConcluded}
        onRename={(newName, newDesc) => {
          setProductName(newName);
          if (typeof newDesc === "string") {
            setProductDescription(newDesc);
          }
        }}
        onArchiveToggle={(newStatus) => {
          setStatus(newStatus);
        }}
      />

      {/* 2. ONLY Message Bubbles Scroll Area */}
      <ChatMessageList
        chatId={chat.id}
        productName={productName}
        messages={messages}
        isProspectTyping={isProspectTyping}
        hasMore={hasMore}
        isLoadingOlder={isLoadingOlder}
        onLoadOlder={handleLoadOlder}
        isConcluded={isConcluded}
        conclusionOutcome={evaluationOutcome}
        conclusionScore={score}
        initialFeedback={chat.ai_feedback}
        planTier={planTier}
        onSelectStarter={handleSelectStarter}
      />

      {/* 3. Input Area (Floating over scroll area on mobile; pinned bar on sm+) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pt-2 pb-[var(--mobile-dock-clearance,max(0.75rem,env(safe-area-inset-bottom)))] sm:pointer-events-auto sm:static sm:p-4 sm:px-6 sm:border-t sm:border-[var(--border-subtle)] sm:bg-[var(--surface-canvas)] shrink-0">
        <div className="pointer-events-auto max-w-3xl mx-auto">
          <ChatInput
            onSend={handleSendMessage}
            onDraftChange={handleDraftChange}
            turnStatusHint={!isConcluded || isArchived ? turnStatusHint : null}
            disabled={isConcluded || isArchived}
            externalValue={seededDraft}
            placeholder={
              isArchived && isConcluded
                ? "Simulation concluded & archived"
                : isArchived
                ? "Simulation archived — resume to continue"
                : isConcluded
                ? "Simulation concluded"
                : "Type a message…"
            }
          />
        </div>
      </div>
    </div>
  );
}
