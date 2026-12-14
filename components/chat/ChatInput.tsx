"use client";

import React, { useState, useRef, useEffect } from "react";
import { ArrowUp } from "lucide-react";

export interface ChatInputProps {
  onSend: (message: string) => void;
  onDraftChange?: (draft: string) => void;
  turnStatusHint?: React.ReactNode;
  disabled?: boolean;
  placeholder?: string;
  externalValue?: string;
}

export function ChatInput({
  onSend,
  onDraftChange,
  turnStatusHint,
  disabled = false,
  placeholder = "Type a message and press Enter...",
  externalValue,
}: ChatInputProps) {
  const [content, setContent] = useState("");
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (typeof externalValue === "string") {
      setContent(externalValue);
      onDraftChange?.(externalValue);
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.style.height = "auto";
        const scrollH = textareaRef.current.scrollHeight;
        setIsOverflowing(scrollH > 140);
        textareaRef.current.style.height = `${Math.min(scrollH, 140)}px`;
      }
    }
  }, [externalValue, onDraftChange]);

  useEffect(() => {
    if (
      !disabled &&
      textareaRef.current &&
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      textareaRef.current.focus();
    }
  }, [disabled]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleSubmit = () => {
    const trimmed = content.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setContent("");
    setIsOverflowing(false);
    onDraftChange?.("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setContent(val);
    onDraftChange?.(val);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const scrollH = textareaRef.current.scrollHeight;
      setIsOverflowing(scrollH > 140);
      textareaRef.current.style.height = `${Math.min(scrollH, 140)}px`;
    }
  };

  const canSubmit = content.trim().length > 0 && !disabled;

  return (
    <div className="w-full flex flex-col">
      <div className="w-full bg-[var(--surface-canvas)]/92 backdrop-blur-md border border-[var(--border-default)] rounded-2xl p-2 shadow-[var(--shadow-surface)] sm:bg-[var(--surface-canvas)] sm:backdrop-blur-none sm:shadow-[var(--shadow-frame)] focus-within:border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]/10 transition-[border-color,box-shadow] flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={1}
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          maxLength={2000}
          className={`flex-1 max-h-[140px] p-2 bg-transparent text-base sm:text-sm leading-[1.5] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none resize-none disabled:opacity-50 ${
            isOverflowing ? "overflow-y-auto" : "overflow-y-hidden"
          } ${disabled ? "whitespace-nowrap truncate" : ""}`}
        />

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          aria-label="Send message"
          className="size-8 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] flex items-center justify-center transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:opacity-30 disabled:pointer-events-none shrink-0 mb-0.5 cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" strokeWidth={2} absoluteStrokeWidth />
        </button>
      </div>

      {turnStatusHint && (
        <div className="min-h-5 mt-1.5 px-2 text-xs text-[var(--ink-muted)] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 t-fade-in">
          {turnStatusHint}
        </div>
      )}
    </div>
  );
}
