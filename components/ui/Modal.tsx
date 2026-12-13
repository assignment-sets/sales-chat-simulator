"use client";

import React, { useId } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useModalTransition } from "@/lib/hooks/useModalTransition";
import { cn } from "@/lib/utils";

export type ModalSize = "sm" | "md" | "lg" | "xl";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  size?: ModalSize;
  fixedHeight?: boolean;
  bodySurface?: "canvas" | "tinted";
  bodyPadding?: "default" | "none";
  title: React.ReactNode;
  titleId?: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  headerBottom?: React.ReactNode;
  footer?: React.ReactNode;
  footerStart?: React.ReactNode;
  overlay?: React.ReactNode;
  showEscHint?: boolean;
  zIndex?: string;
  closeAriaLabel?: string;
  closeOnEscape?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const AUTO_SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "max-w-[440px] max-h-[min(85dvh,520px)]",
  md: "max-w-[560px] max-h-[min(85dvh,600px)]",
  lg: "max-w-[660px] max-h-[min(84dvh,640px)]",
  xl: "max-w-[768px] max-h-[min(85dvh,680px)]",
};

const FIXED_SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "max-w-[440px] h-[min(80dvh,460px)]",
  md: "max-w-[560px] h-[min(82dvh,560px)]",
  lg: "max-w-[660px] h-[min(82dvh,600px)]",
  xl: "max-w-[768px] h-[min(85dvh,660px)]",
};

/**
 * Unified, proportion-locked modal dialog built on transitions.dev (`06-modal`).
 * Enforces standardized desktop/mobile max-width & height tiers, pinned
 * header/footer slots, and a clean internal scroll container with overscroll containment.
 */
export function Modal({
  isOpen,
  onClose,
  size = "md",
  fixedHeight = false,
  bodySurface = "canvas",
  bodyPadding = "default",
  title,
  titleId,
  description,
  icon,
  headerBottom,
  footer,
  footerStart,
  overlay,
  showEscHint = false,
  zIndex = "z-[60]",
  closeAriaLabel = "Close dialog",
  closeOnEscape = true,
  initialFocusRef,
  className,
  bodyClassName,
  children,
}: ModalProps) {
  const generatedId = useId();
  const resolvedTitleId = titleId ?? generatedId;

  const { shouldRender, modalStateClass } = useModalTransition(isOpen);
  const { containerRef, handleBackdropClick } = useFocusTrap<HTMLDivElement>({
    isOpen,
    onClose,
    closeOnEscape,
    initialFocusRef,
  });

  if (!shouldRender) return null;

  const sizeClasses = fixedHeight
    ? FIXED_SIZE_CLASSES[size]
    : AUTO_SIZE_CLASSES[size];

  return (
    <div
      onClick={handleBackdropClick}
      className={cn(
        "t-modal-backdrop fixed inset-0 flex items-center justify-center p-4 sm:p-6 bg-black/38 backdrop-blur-[3px]",
        zIndex,
        modalStateClass
      )}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={resolvedTitleId}
        className={cn(
          "t-modal w-full rounded-[20px] bg-[var(--surface-canvas)] surface-modal overflow-hidden flex flex-col relative",
          sizeClasses,
          modalStateClass,
          className
        )}
      >
        {/* Pinned Header */}
        <div className="shrink-0 bg-[var(--surface-canvas)] border-b border-[var(--border-subtle)]">
          <div className="px-5 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              {icon && (
                <div
                  aria-hidden="true"
                  className="size-10 rounded-[12px] bg-[var(--surface-subtle)] border border-transparent shadow-[var(--shadow-pill)] text-[var(--ink-secondary)] flex items-center justify-center shrink-0"
                >
                  {icon}
                </div>
              )}
              <div className="min-w-0 flex-1 pt-0.5">
                <h2
                  id={resolvedTitleId}
                  className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.015em] leading-[1.25] text-[var(--ink-primary)] text-balance"
                >
                  {title}
                </h2>
                {description && (
                  <p className="text-xs leading-[1.5] text-[var(--ink-muted)] mt-1 text-pretty">
                    {description}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="size-8 -me-1 -mt-0.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 tap-highlight-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <X
                size={16}
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
            </button>
          </div>

          {headerBottom && (
            <div className="px-5 pb-4 sm:px-6">{headerBottom}</div>
          )}
        </div>

        {/* Scrollable Body */}
        <div
          className={cn(
            "flex-1 min-h-0",
            bodySurface === "tinted"
              ? "bg-[var(--surface-subtle)]/70"
              : "bg-[var(--surface-canvas)]",
            bodyPadding === "none"
              ? "p-0 overflow-hidden"
              : "overflow-y-auto overscroll-contain scroll-pt-4 modal-scroll px-5 py-5 sm:px-6 sm:py-6",
            bodyClassName
          )}
        >
          {children}
        </div>

        {/* Pinned Footer */}
        {(footer || footerStart || showEscHint) && (
          <div className="shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-3">
            {footerStart ? (
              <div className="text-xs text-[var(--ink-muted)] min-w-0 truncate">
                {footerStart}
              </div>
            ) : showEscHint ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)] select-none shrink-0">
                <kbd className="px-1.5 py-0.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] font-mono text-[11px] leading-none shadow-[0_1px_0_var(--border-default)]">
                  Esc
                </kbd>
                <span>to close</span>
              </span>
            ) : (
              <span className="sr-only" />
            )}
            {footer && (
              <div className="flex items-center gap-2.5 ms-auto flex-wrap justify-end">
                {footer}
              </div>
            )}
          </div>
        )}

        {/* Optional In-Modal Confirmation Overlay */}
        {overlay}
      </div>
    </div>
  );
}
