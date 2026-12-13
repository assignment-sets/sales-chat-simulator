"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MoreHorizontal,
  Pencil,
  Archive,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Loader } from "@/components/ui/Loader";
import { cn } from "@/lib/utils";

export interface SidebarRowMenuProps {
  chat: {
    id: string;
    product_name: string;
    status?: string;
  };
  isActive: boolean;
  isInProgress: boolean;
  onRename: () => void;
  onArchiveToggle: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
  onOpenChange?: (open: boolean) => void;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  right: number;
  origin: "top-right" | "bottom-right";
}

/**
 * Progressive-disclosure overflow menu for sidebar simulation rows.
 * Powered by `transitions-dev` (`05-menu-dropdown`) with viewport portal
 * positioning so menus never clip inside the scrollable list.
 */
export function SidebarRowMenu({
  chat,
  isActive,
  isInProgress,
  onRename,
  onArchiveToggle,
  onDelete,
  onOpenChange,
}: SidebarRowMenuProps) {
  const [menuState, setMenuState] = useState<"closed" | "open" | "closing">("closed");
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isArchived = chat.status === "ARCHIVED";
  const isOpen = menuState === "open";

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      if (menuState === "closed") return;
      clearTimers();
      setConfirmingDelete(false);
      setMenuState("closing");
      onOpenChange?.(false);

      const closeDurRaw = getComputedStyle(document.documentElement).getPropertyValue(
        "--dropdown-close-dur"
      );
      const closeMs = parseFloat(closeDurRaw) || 150;

      closeTimerRef.current = setTimeout(() => {
        setMenuState("closed");
        setCoords(null);
      }, closeMs);

      if (restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [menuState, clearTimers, onOpenChange]
  );

  const openMenu = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    clearTimers();

    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 168 && rect.top > 168;
    const rightOffset = Math.max(8, window.innerWidth - rect.right);

    setCoords(
      openUpward
        ? {
            bottom: window.innerHeight - rect.top + 6,
            right: rightOffset,
            origin: "bottom-right",
          }
        : {
            top: rect.bottom + 6,
            right: rightOffset,
            origin: "top-right",
          }
    );

    setConfirmingDelete(false);
    setMenuState("open");
    onOpenChange?.(true);
  }, [clearTimers, onOpenChange]);

  const toggleMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isInProgress) return;
    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  };

  // Focus first item when menu opens
  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      firstItem?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  // Dismiss on outside click, Escape, scroll, or resize
  useEffect(() => {
    if (menuState !== "open") return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    };

    const handleScrollOrResize = () => {
      closeMenu();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [menuState, closeMenu]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = -1;

    switch (e.key) {
      case "ArrowDown":
        nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        break;
      case "ArrowUp":
        nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = items.length - 1;
        break;
      default:
        return;
    }

    e.preventDefault();
    items[nextIndex]?.focus({ preventScroll: true });
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!confirmingDelete) {
      setConfirmingDelete(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setConfirmingDelete(false);
      }, 3500);
      return;
    }

    closeMenu();
    onDelete(e);
  };

  const menuPortal =
    menuState !== "closed" && coords && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Actions for ${chat.product_name}`}
            data-origin={coords.origin}
            onKeyDown={handleMenuKeyDown}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              right: `${coords.right}px`,
            }}
            className={cn(
              "t-dropdown z-[120] min-w-[164px] rounded-xl bg-[var(--surface-canvas)] surface-elevated p-1",
              menuState === "open" && "is-open",
              menuState === "closing" && "is-closing"
            )}
          >
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                closeMenu();
                onRename();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 lg:py-1.5 rounded-lg text-[0.8125rem] lg:text-[0.75rem] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)] focus-visible:text-[var(--ink-primary)] text-start transition-colors duration-(--duration-quick) cursor-pointer [-webkit-tap-highlight-color:transparent]"
            >
              <Pencil
                size={14}
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>Rename</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                closeMenu();
                onArchiveToggle(e);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 lg:py-1.5 rounded-lg text-[0.8125rem] lg:text-[0.75rem] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)] focus-visible:text-[var(--ink-primary)] text-start transition-colors duration-(--duration-quick) cursor-pointer [-webkit-tap-highlight-color:transparent]"
            >
              {isArchived ? (
                <>
                  <RotateCcw
                    size={14}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="text-[var(--ink-muted)] shrink-0"
                  />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Archive
                    size={14}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="text-[var(--ink-muted)] shrink-0"
                  />
                  <span>Archive</span>
                </>
              )}
            </button>

            <div className="my-1 border-t border-[var(--border-subtle)]" />

            <button
              type="button"
              role="menuitem"
              onClick={handleDeleteClick}
              className={cn(
                "w-full flex items-center gap-2.5 px-2.5 py-2 lg:py-1.5 rounded-lg text-[0.8125rem] lg:text-[0.75rem] text-start transition-colors duration-(--duration-quick) cursor-pointer [-webkit-tap-highlight-color:transparent]",
                confirmingDelete
                  ? "bg-red-50 text-red-700 font-semibold focus-visible:outline-none focus-visible:bg-red-100"
                  : "font-medium text-red-600 hover:text-red-700 hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)]"
              )}
            >
              <Trash2
                size={14}
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{confirmingDelete ? "Confirm delete?" : "Delete"}</span>
            </button>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleMenu}
        disabled={isInProgress}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Actions for ${chat.product_name}`}
        title="More actions"
        className={cn(
          "w-8 h-8 lg:w-7 lg:h-7 rounded-lg flex items-center justify-center shrink-0 transition-[opacity,background-color,color] duration-150 cursor-pointer [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] disabled:cursor-wait",
          isInProgress || isOpen
            ? "opacity-100 bg-[var(--surface-muted)] text-[var(--ink-primary)]"
            : isActive
            ? "opacity-100 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)]"
            : "opacity-75 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-canvas)] lg:[@media(hover:hover)]:opacity-0 lg:[@media(hover:hover)]:group-hover:opacity-100 lg:[@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100"
        )}
      >
        {isInProgress ? (
          <Loader size="sm" tone="current" decorative />
        ) : (
          <MoreHorizontal
            size={15}
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
          />
        )}
      </button>

      {menuPortal}
    </>
  );
}
