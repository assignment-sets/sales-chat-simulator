"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { parseCssMs } from "@/components/public/transitions/utils";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/shadcn/button";
import { Empty, EmptyDescription } from "@/components/ui/shadcn/empty";
import { notify } from "@/lib/toast";
import {
  SessionSummary,
  SessionTranscript,
  type PracticeSession,
  type TranscriptData,
} from "./SessionTranscript";

export interface MemberSimulationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string | null;
  userEmail: string;
  userName?: string;
}

function InspectionData<T>({
  path,
  label,
  active = true,
  children,
}: {
  path: string;
  label: string;
  active?: boolean;
  children: (data: T) => React.ReactNode;
}) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || `Could not load ${label}.`);
        }
        const result = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch (error) {
        if (controller.signal.aborted) return;
        notify.error(error instanceof Error ? error.message : `Could not load ${label}.`);
        setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [path, label, attempt, active]);

  if (failed) {
    return (
      <Empty className="min-h-full">
        <EmptyDescription>Could not load {label}.</EmptyDescription>
        <Button variant="outline" onClick={() => {
          setFailed(false);
          setAttempt((value) => value + 1);
        }}>
          Try again
        </Button>
      </Empty>
    );
  }
  if (!data) return <Loader className="min-h-full" label={`Loading ${label}…`} />;
  return children(data);
}

export function SessionList({
  simulations,
  onSelect,
}: {
  simulations: PracticeSession[];
  onSelect: (id: string, trigger: HTMLButtonElement) => void;
}) {
  if (!simulations.length) {
    return (
      <Empty className="min-h-full">
        <EmptyDescription>This member has no practice sessions yet.</EmptyDescription>
      </Empty>
    );
  }

  return (
    <ul aria-label="Practice sessions" className="divide-y divide-border px-2 py-1 sm:px-3">
      {simulations.map((session) => (
        <li key={session.id} className="py-1">
          <button
            type="button"
            onClick={(event) => onSelect(session.id, event.currentTarget)}
            className="app-focus flex w-full items-center justify-between gap-3 rounded-xl p-3 text-start hover:bg-muted motion-safe:transition-colors"
          >
            <span className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
              <span className="block text-[15px] font-semibold">
                <span className="sr-only">View transcript for </span>
                <bdi>{session.product_name}</bdi>
              </span>
              <SessionSummary session={session} />
            </span>
            <ChevronRight aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-muted-foreground rtl:-scale-x-100" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MemberSimulationsModal({
  isOpen,
  onClose,
  userId,
  userEmail,
  userName,
}: MemberSimulationsModalProps) {
  const [chatId, setChatId] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const identity = userName && userName !== userEmail ? `${userName} (${userEmail})` : userEmail;

  // Reset on entry so the current view stays intact during the close transition.
  useLayoutEffect(() => {
    if (isOpen) {
      setShowTranscript(false);
      setChatId(null);
    } else trigger.current = null;
  }, [isOpen, userId]);

  // Cancel pending requests on Back, but retain the rendered page through its exit.
  useEffect(() => {
    if (!chatId || showTranscript) return;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0 : parseCssMs("--page-fade-dur", 250);
    const timer = window.setTimeout(() => setChatId(null), delay);
    return () => window.clearTimeout(timer);
  }, [chatId, showTranscript]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    if (showTranscript) {
      back.current?.focus({ preventScroll: true });
    } else {
      trigger.current?.focus({ preventScroll: true });
      trigger.current = null;
    }
  }, [showTranscript, isOpen]);

  useEffect(() => {
    if (!isOpen || !showTranscript) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setShowTranscript(false);
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, showTranscript]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnEscape={!showTranscript}
      size="lg"
      fixedHeight
      className="text-foreground"
      bodyPadding="none"
      bodyClassName="overflow-clip"
      title={showTranscript ? "Session transcript" : "Practice sessions"}
      description={<span className="line-clamp-2 wrap-anywhere" title={identity}>{identity}</span>}
    >
      <div className="t-page-slide h-full" data-page={showTranscript ? "2" : "1"}>
        <div data-page-id="1" inert={showTranscript} className="t-page modal-scroll overflow-y-auto overscroll-contain">
          {userId && (
            <InspectionData<{ simulations: PracticeSession[] }>
              key={userId}
              path={`/api/dashboard/members/${userId}/chats`}
              label="practice sessions"
            >
              {({ simulations }) => (
                <SessionList
                  simulations={simulations}
                  onSelect={(id, button) => {
                    trigger.current = button;
                    setChatId(id);
                    setShowTranscript(true);
                  }}
                />
              )}
            </InspectionData>
          )}
        </div>
        <div data-page-id="2" inert={!showTranscript} className="t-page flex flex-col">
          {chatId && (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-6">
                <Button ref={back} variant="outline" onClick={() => setShowTranscript(false)}>
                  <ArrowLeft aria-hidden strokeWidth={1.75} className="rtl:-scale-x-100" />
                  Back
                </Button>
                <span className="text-[13px] text-muted-foreground">Read only</span>
              </div>
              <div
                key={chatId}
                tabIndex={0}
                role="region"
                aria-label="Transcript"
                className="modal-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:-outline-offset-2!"
              >
                <InspectionData<TranscriptData> path={`/api/dashboard/chats/${chatId}`} label="transcript" active={showTranscript}>
                  {(data) => <SessionTranscript {...data} />}
                </InspectionData>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
