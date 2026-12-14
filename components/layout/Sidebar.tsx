"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { RenameChatModal } from "@/components/chat/RenameChatModal";
import { DissolveSearchInput } from "@/components/ui/DissolveSearchInput";
import { SidebarRowMenu } from "@/components/layout/SidebarRowMenu";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { SubtleNumber } from "@/components/public/transitions/SubtleNumber";
import { Plus, MessageSquare, X, PanelLeftClose } from "lucide-react";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export interface ChatSummary {
  id: string;
  product_name: string;
  product_description?: string;
  status?: string;
  created_at: string;
}

export interface SidebarProps {
  chats: ChatSummary[];
  isOpen: boolean;
  onToggle?: () => void;
  onCloseMobile?: () => void;
  onNewChat: () => void;
  onDeleteChat?: (chatId: string) => Promise<void>;
  /** Adds top clearance on desktop when the navbar floats transparently over `/chats`. */
  floatingHeader?: boolean;
}

export function Sidebar({
  chats,
  isOpen,
  onToggle,
  onCloseMobile,
  onNewChat,
  onDeleteChat,
  floatingHeader = false,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [localChats, setLocalChats] = useState<ChatSummary[]>(chats);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"active" | "archived">("active");
  const [renamingChat, setRenamingChat] = useState<ChatSummary | null>(null);
  const [actionInProgress, setActionInProgress] = useState<Record<string, boolean>>({});
  const [openMenuChatId, setOpenMenuChatId] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showNewTooltip, setShowNewTooltip] = useState(false);

  // Synchronize when server props update
  useEffect(() => {
    setLocalChats(chats);
  }, [chats]);

  // Synchronize cross-component events (e.g. ChatHeader or ChatRoom actions)
  useEffect(() => {
    const handleStatusChange = (e: Event) => {
      const detail = (e as CustomEvent<{ chatId: string; status: string }>).detail;
      if (!detail?.chatId) return;
      setLocalChats((prev) =>
        prev.map((c) => (c.id === detail.chatId ? { ...c, status: detail.status } : c))
      );
    };

    const handleRenamed = (e: Event) => {
      const detail = (e as CustomEvent<{
        chatId: string;
        productName: string;
        productDescription?: string;
      }>).detail;
      if (!detail?.chatId) return;
      setLocalChats((prev) =>
        prev.map((c) =>
          c.id === detail.chatId
            ? {
                ...c,
                product_name: detail.productName,
                product_description: detail.productDescription ?? c.product_description,
              }
            : c
        )
      );
    };

    const handleDeleted = (e: Event) => {
      const detail = (e as CustomEvent<{ chatId: string }>).detail;
      if (!detail?.chatId) return;
      setLocalChats((prev) => prev.filter((c) => c.id !== detail.chatId));
    };

    window.addEventListener("chat:status-change", handleStatusChange);
    window.addEventListener("chat:renamed", handleRenamed);
    window.addEventListener("chat:deleted", handleDeleted);

    return () => {
      window.removeEventListener("chat:status-change", handleStatusChange);
      window.removeEventListener("chat:renamed", handleRenamed);
      window.removeEventListener("chat:deleted", handleDeleted);
    };
  }, []);

  const activeCount = useMemo(
    () => localChats.filter((c) => c.status !== "ARCHIVED").length,
    [localChats]
  );
  const archivedCount = useMemo(
    () => localChats.filter((c) => c.status === "ARCHIVED").length,
    [localChats]
  );

  const filteredChats = useMemo(() => {
    return localChats.filter((chat) => {
      const isArchived = chat.status === "ARCHIVED";
      if (activeTab === "active" && isArchived) return false;
      if (activeTab === "archived" && !isArchived) return false;

      const query = searchQuery.trim().toLowerCase();
      if (!query) return true;

      const nameMatch = chat.product_name.toLowerCase().includes(query);
      const descMatch = (chat.product_description || "").toLowerCase().includes(query);
      return nameMatch || descMatch;
    });
  }, [localChats, activeTab, searchQuery]);

  const handleArchiveToggle = async (e: React.MouseEvent, chat: ChatSummary) => {
    e.preventDefault();
    e.stopPropagation();

    if (actionInProgress[chat.id]) return;

    const isArchived = chat.status === "ARCHIVED";
    const action = isArchived ? "resume" : "archive";
    const nextStatus = isArchived ? "ACTIVE" : "ARCHIVED";

    // Optimistically update local state so the conversation instantly moves across tabs
    setLocalChats((prev) =>
      prev.map((c) => (c.id === chat.id ? { ...c, status: nextStatus } : c))
    );

    try {
      setActionInProgress((prev) => ({ ...prev, [chat.id]: true }));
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
      const confirmedStatus = json.chat?.status || nextStatus;

      setLocalChats((prev) =>
        prev.map((c) => (c.id === chat.id ? { ...c, status: confirmedStatus } : c))
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("chat:status-change", {
            detail: { chatId: chat.id, status: confirmedStatus },
          })
        );
      }

      notify.success(isArchived ? "Simulation resumed" : "Simulation archived");
      router.refresh();
    } catch (err) {
      setLocalChats((prev) =>
        prev.map((c) => (c.id === chat.id ? { ...c, status: chat.status } : c))
      );
      notify.error(err instanceof Error ? err.message : `Failed to ${action} simulation`);
    } finally {
      setActionInProgress((prev) => ({ ...prev, [chat.id]: false }));
    }
  };

  const handleDelete = async (e: React.MouseEvent, chatId: string) => {
    e.preventDefault();
    e.stopPropagation();

    if (actionInProgress[chatId]) return;

    const previous = localChats;
    setLocalChats((prev) => prev.filter((c) => c.id !== chatId));

    if (onDeleteChat) {
      await onDeleteChat(chatId);
      return;
    }

    try {
      setActionInProgress((prev) => ({ ...prev, [chatId]: true }));
      const res = await fetch(`/api/chats/${chatId}`, { method: "DELETE" });
      if (res.ok) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("chat:deleted", { detail: { chatId } })
          );
        }
        notify.success("Simulation deleted");
        if (pathname === `/chats/${chatId}`) {
          router.push("/chats");
        } else {
          router.refresh();
        }
      } else {
        setLocalChats(previous);
        notify.error("Failed to delete simulation");
      }
    } catch (err) {
      setLocalChats(previous);
      console.error("Failed to delete chat", err);
      notify.error("Failed to delete simulation");
    } finally {
      setActionInProgress((prev) => ({ ...prev, [chatId]: false }));
    }
  };

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && window.innerWidth < 1024) {
        onCloseMobile?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCloseMobile]);

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
    } catch {
      return "";
    }
  };

  const tabOptions = useMemo(
    () => [
      {
        value: "active" as const,
        label: (
          <span className="inline-flex items-center justify-center gap-0.5 tabular-nums">
            Active (<SubtleNumber value={activeCount} />)
          </span>
        ),
      },
      {
        value: "archived" as const,
        label: (
          <span className="inline-flex items-center justify-center gap-0.5 tabular-nums">
            Archived (<SubtleNumber value={archivedCount} />)
          </span>
        ),
      },
    ],
    [activeCount, archivedCount]
  );

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        onClick={onCloseMobile}
        aria-hidden="true"
        className={cn(
          "fixed inset-0 z-40 lg:hidden bg-[oklch(15.5%_0.004_260/0.32)] backdrop-blur-[2px] transition-opacity ease-(--fade-ease) motion-reduce:transition-none",
          isOpen
            ? "opacity-100 pointer-events-auto duration-(--drawer-scrim-in-dur)"
            : "opacity-0 pointer-events-none duration-(--drawer-scrim-out-dur)"
        )}
      />

      {/* Sidebar Container */}
      <aside
        aria-label="Simulation history"
        inert={!isOpen || undefined}
        className={cn(
          "fixed lg:static inset-y-0 start-0 z-50 lg:z-0 bg-[var(--surface-canvas)] lg:bg-[var(--surface-subtle)] border-[var(--border-subtle)] shadow-[var(--shadow-elevated)] lg:shadow-none flex flex-col h-dvh lg:h-full rounded-e-2xl lg:rounded-none shrink-0 overflow-hidden will-change-[translate,opacity] transition-[translate,transform,width,opacity] ease-(--drawer-ease) motion-reduce:transition-none",
          isOpen
            ? "w-[min(18.5rem,85vw)] lg:w-72 translate-x-0 border-e opacity-100 pointer-events-auto duration-(--drawer-open-dur)"
            : "w-[min(18.5rem,85vw)] -translate-x-full rtl:translate-x-full lg:translate-x-0 lg:rtl:translate-x-0 lg:w-0 lg:border-transparent lg:opacity-0 pointer-events-none duration-(--drawer-close-dur)"
        )}
      >
        <div
          className={cn(
            "w-[min(18.5rem,85vw)] lg:w-72 min-w-0 lg:min-w-[18rem] flex flex-col h-full shrink-0 transition-[translate,transform] ease-(--drawer-ease) motion-reduce:transition-none",
            isOpen
              ? "translate-x-0 duration-(--drawer-open-dur)"
              : "lg:-translate-x-full lg:rtl:translate-x-full duration-(--drawer-close-dur)"
          )}
        >
          {/* Sticky Control Zone */}
          <div
            className={cn(
              "px-3 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 flex flex-col gap-2.5 shrink-0 border-b transition-colors duration-150",
              floatingHeader ? "lg:pt-[4.125rem]" : "lg:pt-2.5",
              isScrolled ? "border-[var(--border-subtle)]" : "border-[var(--border-subtle)]/60"
            )}
          >
            {/* Compact Pane Header + Collapse Trigger */}
            <div className="flex items-center justify-between gap-2 min-h-8">
              <h2 className="ps-0.5 text-[1rem] font-semibold leading-[1.25] tracking-[-0.015em] text-[var(--ink-primary)]">
                Simulations
              </h2>

              {onToggle ? (
                <button
                  type="button"
                  onClick={onToggle}
                  aria-label="Close sidebar"
                  title="Close sidebar"
                  className="size-9 lg:size-8 rounded-full lg:rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] transition-colors duration-150 cursor-pointer shrink-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <X
                    size={16}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="lg:hidden"
                  />
                  <PanelLeftClose
                    size={16}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="hidden lg:block rtl:-scale-x-100"
                  />
                </button>
              ) : onCloseMobile ? (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close sidebar"
                  title="Close sidebar"
                  className="size-9 lg:size-8 lg:hidden rounded-full lg:rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] transition-colors duration-150 cursor-pointer shrink-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <X size={16} strokeWidth={1.75} absoluteStrokeWidth aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {/* Modular Search + Compact New Practice Action */}
            <div className="flex items-center gap-2">
              <DissolveSearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search simulations…"
                ariaLabel="Search simulations"
                className="flex-1 min-w-0"
              />

              <span
                className="t-tt-group shrink-0"
                onPointerLeave={() => setShowNewTooltip(false)}
              >
                <button
                  type="button"
                  onClick={onNewChat}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== "touch") setShowNewTooltip(true);
                  }}
                  onFocus={() => setShowNewTooltip(true)}
                  onBlur={() => setShowNewTooltip(false)}
                  aria-label="New Practice"
                  aria-describedby="sidebar-new-practice-tt"
                  className="w-10 h-10 lg:w-9 lg:h-9 rounded-xl bg-[var(--surface-ink)] text-[var(--surface-canvas)] inline-flex items-center justify-center shadow-[var(--shadow-pill)] hover:opacity-90 active:scale-[0.96] transition-[opacity,transform] duration-150 cursor-pointer shrink-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Plus
                    size={16}
                    strokeWidth={2.2}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                </button>

                <span
                  id="sidebar-new-practice-tt"
                  role="tooltip"
                  aria-hidden={!showNewTooltip}
                  data-show={showNewTooltip ? "true" : "false"}
                  className="t-tt t-tt--end z-50 text-[0.75rem] font-medium leading-none"
                >
                  <span className="t-tt-text">New practice</span>
                </span>
              </span>
            </div>

            {/* Segmented Filter Control (Sliding Pill) */}
            <SegmentedControl
              fullWidth
              size="sm"
              ariaLabel="Filter simulations"
              value={activeTab}
              onChange={setActiveTab}
              options={tabOptions}
              style={{ "--tabs-bar-bg": "var(--surface-muted)" } as React.CSSProperties}
            />
          </div>

          {/* Scrollable Thread List */}
          <div
            onScroll={(e) => setIsScrolled(e.currentTarget.scrollTop > 2)}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-1"
          >
            {filteredChats.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-[0.8125rem] leading-[1.5] text-[var(--ink-muted)] text-pretty">
                  {searchQuery.trim()
                    ? `No simulations matching “${searchQuery.trim()}”.`
                    : activeTab === "archived"
                    ? "No archived simulations."
                    : "No active practice sessions yet. Click “New Practice” to begin."}
                </p>
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="mt-2.5 text-[0.75rem] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] cursor-pointer transition-colors"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isActive = pathname === `/chats/${chat.id}`;
                const isInProgress = Boolean(actionInProgress[chat.id]);
                const isMenuOpen = openMenuChatId === chat.id;

                return (
                  <div
                    key={chat.id}
                    className={cn(
                      "group relative flex items-center rounded-xl border transition-[background-color,box-shadow,border-color] duration-150",
                      isActive
                        ? "bg-[var(--surface-canvas)] border-transparent shadow-[var(--shadow-pill)]"
                        : isMenuOpen
                        ? "bg-[var(--surface-muted)] border-transparent"
                        : "border-transparent hover:bg-[var(--surface-muted)]",
                      isInProgress && "opacity-60"
                    )}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute start-1 top-2.5 bottom-2.5 w-[2.5px] rounded-full bg-[var(--accent-indicator)] pointer-events-none"
                      />
                    )}

                    <Link
                      href={`/chats/${chat.id}`}
                      onClick={onCloseMobile}
                      title={chat.product_name}
                      className="flex-1 min-w-0 flex items-center gap-2.5 ps-3.5 pe-1 py-2.5 rounded-xl text-start focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] [-webkit-tap-highlight-color:transparent]"
                    >
                      <MessageSquare
                        size={15}
                        strokeWidth={isActive ? 2 : 1.5}
                        absoluteStrokeWidth
                        fill={isActive ? "currentColor" : "none"}
                        fillOpacity={isActive ? 0.12 : 0}
                        aria-hidden="true"
                        className={cn(
                          "shrink-0 transition-colors duration-150",
                          isActive
                            ? "text-[var(--ink-primary)]"
                            : "text-[var(--ink-muted)] group-hover:text-[var(--ink-secondary)]"
                        )}
                      />
                      <div className="flex-1 min-w-0">
                        <div
                          className={cn(
                            "truncate text-[0.8125rem] leading-[1.35] tracking-[-0.005em] transition-colors duration-150",
                            isActive
                              ? "font-semibold text-[var(--ink-primary)]"
                              : "font-medium text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]"
                          )}
                        >
                          <bdi>{chat.product_name}</bdi>
                        </div>
                        <div className="mt-0.5 text-[0.75rem] leading-[1.35] tabular-nums text-[var(--ink-muted)]">
                          {formatDate(chat.created_at)}
                        </div>
                      </div>
                    </Link>

                    <div className="pe-1.5 shrink-0">
                      <SidebarRowMenu
                        chat={chat}
                        isActive={isActive}
                        isInProgress={isInProgress}
                        onRename={() => setRenamingChat(chat)}
                        onArchiveToggle={(e) => handleArchiveToggle(e, chat)}
                        onDelete={(e) => handleDelete(e, chat.id)}
                        onOpenChange={(open) =>
                          setOpenMenuChatId(open ? chat.id : null)
                        }
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {renamingChat && (
        <RenameChatModal
          isOpen={Boolean(renamingChat)}
          onClose={() => setRenamingChat(null)}
          chatId={renamingChat.id}
          initialProductName={renamingChat.product_name}
          initialProductDescription={renamingChat.product_description || ""}
          onSuccess={(updated) => {
            setLocalChats((prev) =>
              prev.map((c) =>
                c.id === renamingChat.id
                  ? {
                      ...c,
                      product_name: updated.productName,
                      product_description:
                        updated.productDescription ?? c.product_description,
                    }
                  : c
              )
            );
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("chat:renamed", {
                  detail: {
                    chatId: renamingChat.id,
                    productName: updated.productName,
                    productDescription: updated.productDescription,
                  },
                })
              );
            }
            router.refresh();
          }}
        />
      )}
    </>
  );
}
