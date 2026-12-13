"use client";

import React, { useState, useRef, useId } from "react";
import {
  FileText,
  X,
  Pencil,
  Archive,
  RotateCcw,
  MoreHorizontal,
  Download,
} from "lucide-react";
import { RenameChatModal } from "@/components/chat/RenameChatModal";
import { MenuDropdown } from "@/components/chat/MenuDropdown";
import { ToolbarTooltipGroup } from "@/components/chat/ToolbarTooltipGroup";
import { SubtleNumber } from "@/components/public/transitions";
import { Loader } from "@/components/ui/Loader";
import { exportChatAsMarkdown } from "@/lib/exportChat";
import { PlanTier } from "@/lib/plans";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/components/layout/SidebarContext";

export interface ChatHeaderProps {
  chatId?: string;
  productName: string;
  productDescription: string;
  messageCount: number;
  planTier?: PlanTier;
  status?: string;
  isConcluded?: boolean;
  onRename?: (newName: string, newDesc?: string) => void;
  onArchiveToggle?: (newStatus: string) => void;
}

export function ChatHeader({
  chatId,
  productName,
  productDescription,
  messageCount,
  status = "ACTIVE",
  isConcluded = false,
  onRename,
  onArchiveToggle,
}: ChatHeaderProps) {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const { isOpen: isSidebarOpen } = useSidebar();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const menuId = useId();

  const isArchived = status === "ARCHIVED";

  const handleArchiveToggle = async () => {
    if (!chatId || isArchiving) return;

    const action = isArchived ? (isConcluded ? "unarchive" : "resume") : "archive";
    try {
      setIsArchiving(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to ${action} simulation`);
      }

      const json = await res.json();
      const updatedStatus = json.chat?.status || (isArchived ? "ACTIVE" : "ARCHIVED");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("chat:status-change", {
            detail: { chatId, status: updatedStatus },
          })
        );
      }
      notify.success(
        isArchived
          ? isConcluded
            ? "Simulation unarchived"
            : "Simulation resumed"
          : "Simulation archived"
      );
      onArchiveToggle?.(updatedStatus);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : `Failed to ${action} simulation`);
    } finally {
      setIsArchiving(false);
    }
  };

  const handleExport = async () => {
    if (!chatId || isExporting) return;
    try {
      setIsExporting(true);
      const res = await fetch(`/api/chats/${chatId}`);
      if (!res.ok) {
        throw new Error("Failed to fetch chat data for export");
      }

      const { chat, messages } = await res.json();
      exportChatAsMarkdown({
        product_name: chat.product_name,
        product_description: chat.product_description,
        created_at: chat.created_at,
        messages: messages || [],
      });

      notify.success("Transcript exported successfully");
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to export chat");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <header
        className={cn(
          "h-14 border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)]/95 backdrop-blur-xs px-3 sm:px-6 flex items-center justify-between gap-3 shrink-0 relative z-20 transition-[padding] ease-(--drawer-ease) motion-reduce:transition-none",
          isSidebarOpen
            ? "duration-(--drawer-open-dur)"
            : "lg:ps-14 duration-(--drawer-close-dur)"
        )}
      >
        {/* Leading Group: Identity & Quiet Metadata */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <h1
            className="text-sm font-semibold leading-[1.25] tracking-[-0.01em] text-[var(--ink-primary)] truncate"
            title={productName}
          >
            <bdi>{productName}</bdi>
          </h1>

          {chatId && (
            <button
              type="button"
              onClick={() => setIsRenameOpen(true)}
              className="hidden sm:inline-flex size-7 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              aria-label="Edit simulation title"
              title="Edit simulation details"
            >
              <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} absoluteStrokeWidth />
            </button>
          )}

          <span className="hidden sm:inline-flex items-center gap-2 text-xs text-[var(--ink-muted)] shrink-0">
            <span aria-hidden="true" className="text-[var(--border-default)]">
              ·
            </span>
            <span className="font-mono tabular-nums inline-flex items-baseline gap-1">
              <SubtleNumber value={messageCount} />
              <span>{messageCount === 1 ? "message" : "messages"}</span>
            </span>
          </span>

          {isArchived && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] shrink-0">
              <span aria-hidden="true" className="text-[var(--border-default)]">
                ·
              </span>
              <span>Archived</span>
            </span>
          )}
        </div>

        {/* Trailing Group: Tactile Interactive Controls with Traveling Tooltip */}
        <ToolbarTooltipGroup
          placement="bottom"
          suppress={isPopoverOpen || isMenuOpen}
          className="flex items-center gap-2 shrink-0"
        >
          <button
            ref={buttonRef}
            type="button"
            onClick={() => {
              setIsMenuOpen(false);
              setIsPopoverOpen((prev) => !prev);
            }}
            aria-expanded={isPopoverOpen}
            aria-controls={popoverId}
            aria-haspopup="dialog"
            data-tooltip="View pitch & policies"
            data-open={isPopoverOpen ? "true" : "false"}
            className={cn(
              "t-acc h-8 ps-2.5 sm:ps-3 pe-2 sm:pe-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 surface-card-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              isPopoverOpen
                ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                : "bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            )}
          >
            <FileText
              className="hidden sm:inline-block w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
              strokeWidth={1.75}
              absoluteStrokeWidth
            />
            <span className="sm:hidden">Pitch</span>
            <span className="hidden sm:inline">Pitch & Policies</span>
            <span
              className="t-acc-chevron inline-flex items-center justify-center text-[var(--ink-muted)] shrink-0"
              aria-hidden="true"
            >
              <svg
                width="14"
                height="14"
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

          {isArchived && chatId && (
            <button
              type="button"
              onClick={handleArchiveToggle}
              disabled={isArchiving}
              data-tooltip={isConcluded ? "Unarchive simulation" : "Resume practice"}
              className="h-8 ps-2.5 pe-3 rounded-lg bg-[var(--surface-canvas)] surface-card-interactive text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              {isArchiving ? (
                <Loader size="sm" tone="current" decorative />
              ) : (
                <RotateCcw
                  className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0"
                  strokeWidth={1.75}
                  absoluteStrokeWidth
                />
              )}
              <span>{isConcluded ? "Unarchive" : "Resume"}</span>
            </button>
          )}

          {chatId && (
            <div className="relative">
              <button
                ref={menuTriggerRef}
                type="button"
                onClick={() => {
                  setIsPopoverOpen(false);
                  setIsMenuOpen((prev) => !prev);
                }}
                aria-label="More simulation actions"
                aria-expanded={isMenuOpen}
                aria-controls={menuId}
                aria-haspopup="menu"
                data-tooltip="More actions"
                className={cn(
                  "size-8 rounded-lg surface-card-interactive inline-flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                  isMenuOpen
                    ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                    : "bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                )}
              >
                <MoreHorizontal
                  className="w-4 h-4"
                  strokeWidth={1.75}
                  absoluteStrokeWidth
                />
              </button>

              <MenuDropdown
                id={menuId}
                isOpen={isMenuOpen}
                onClose={() => setIsMenuOpen(false)}
                triggerRef={menuTriggerRef}
                origin="top-right"
                role="menu"
                ariaLabel="Simulation actions"
                className="absolute end-0 top-[calc(100%+8px)] z-30 w-52 rounded-xl bg-[var(--surface-canvas)] p-1 surface-elevated"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsRenameOpen(true);
                  }}
                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] text-start transition-colors cursor-pointer"
                >
                  <Pencil
                    className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                  />
                  <span>Edit Details</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false);
                    handleExport();
                  }}
                  disabled={isExporting}
                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] text-start transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download
                    className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                  />
                  <span>Export Transcript</span>
                </button>

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false);
                    handleArchiveToggle();
                  }}
                  className="w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] text-start transition-colors cursor-pointer"
                >
                  {isArchived ? (
                    <>
                      <RotateCcw
                        className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                      />
                      <span>
                        {isConcluded ? "Unarchive Simulation" : "Resume Simulation"}
                      </span>
                    </>
                  ) : (
                    <>
                      <Archive
                        className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                      />
                      <span>Archive Simulation</span>
                    </>
                  )}
                </button>
              </MenuDropdown>
            </div>
          )}
        </ToolbarTooltipGroup>

        {/* Floating Pitch & Policies Popover */}
        <MenuDropdown
          id={popoverId}
          isOpen={isPopoverOpen}
          onClose={() => setIsPopoverOpen(false)}
          triggerRef={buttonRef}
          origin="top-right"
          role="dialog"
          ariaLabel="Pitch, Pricing and Policies"
          className="absolute top-[calc(100%+8px)] end-3 sm:end-6 z-40 w-[calc(100vw-1.5rem)] sm:w-[26rem] max-w-lg rounded-2xl bg-[var(--surface-canvas)] surface-elevated overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText
                className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0"
                strokeWidth={1.75}
                absoluteStrokeWidth
              />
              <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                Pitch, Pricing & Policies
              </span>
              <span className="sm:hidden text-[11px] font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                · {messageCount}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {chatId && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPopoverOpen(false);
                    setIsRenameOpen(true);
                  }}
                  className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] px-2 py-1 rounded-md hover:bg-[var(--surface-muted)]/70 transition-colors cursor-pointer"
                >
                  Edit
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsPopoverOpen(false)}
                className="size-7 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)]/70 inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} absoluteStrokeWidth />
              </button>
            </div>
          </div>

          <div className="px-4 py-3.5 max-h-72 overflow-y-auto overscroll-contain text-[0.8125rem] leading-[1.6] text-[var(--ink-secondary)] public-prose whitespace-pre-wrap break-words">
            {productDescription || "No pitch details added yet."}
          </div>
        </MenuDropdown>
      </header>

      {chatId && (
        <RenameChatModal
          isOpen={isRenameOpen}
          onClose={() => setIsRenameOpen(false)}
          chatId={chatId}
          initialProductName={productName}
          initialProductDescription={productDescription}
          onSuccess={(updated) => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("chat:renamed", {
                  detail: {
                    chatId,
                    productName: updated.productName,
                    productDescription: updated.productDescription,
                  },
                })
              );
            }
            onRename?.(updated.productName, updated.productDescription);
          }}
        />
      )}
    </>
  );
}
