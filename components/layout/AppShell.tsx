"use client";

import React, { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { notify } from "@/lib/toast";
import { Navbar } from "@/components/layout/Navbar";
import { Sidebar, ChatSummary } from "@/components/layout/Sidebar";
import { NewChatDialog } from "@/components/chat/NewChatDialog";
import { SidebarProvider, useSidebar } from "@/components/layout/SidebarContext";
import { ActiveOrgProvider, useActiveOrg } from "@/components/layout/ActiveOrgContext";
import { Organization, OrganizationMembership, OrgRole } from "@/lib/tenant";
import { PanelLeftOpen } from "lucide-react";

export interface AppShellProps {
  userEmail?: string;
  userName?: string;
  hasPassword?: boolean;
  chats: ChatSummary[];
  activeOrg?: Organization;
  activeRole?: OrgRole;
  organizations?: OrganizationMembership[];
  children: React.ReactNode;
}

function AppShellContent({
  userEmail,
  userName,
  hasPassword = true,
  chats,
  activeOrg,
  activeRole,
  organizations,
  children,
}: AppShellProps) {
  const { isOpen, toggleSidebar, closeMobile } = useSidebar();
  const { ensureActiveOrg } = useActiveOrg();
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const isFloatingNavbar = pathname === "/chats";

  useEffect(() => {
    if (hasPassword !== false) return;
    const key = "chat2sell_pwd_prompt_shown";
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Ignore storage errors in restricted contexts
    }
    notify.info("You signed in with Google. Set a password anytime in Settings.");
  }, [hasPassword]);

  const handleCreateChat = async (data: {
    productName: string;
    productDescription: string;
  }) => {
    const resolvedOrg = activeOrg?.id ? activeOrg : await ensureActiveOrg();
    if (!resolvedOrg?.id) {
      throw new Error("Could not load your workspace. Please try again in a moment.");
    }

    const res = await fetch("/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: resolvedOrg.id,
        product_name: data.productName,
        product_description: data.productDescription,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to create simulation");
    }

    const { chat } = await res.json();
    setIsNewChatOpen(false);
    router.push(`/chats/${chat.id}`);
    router.refresh();
  };

  return (
    <div className="relative h-screen h-dvh max-h-dvh bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col font-sans overflow-hidden">
      <Navbar
        userEmail={userEmail}
        userName={userName}
        hasPassword={hasPassword}
        onToggleSidebar={toggleSidebar}
        isSidebarOpen={isOpen}
        activeOrg={activeOrg}
        activeRole={activeRole}
        organizations={organizations}
        floating={isFloatingNavbar}
      />

      <div className="flex-1 flex overflow-hidden min-h-0">
        <Sidebar
          chats={chats}
          isOpen={isOpen}
          onToggle={toggleSidebar}
          onCloseMobile={closeMobile}
          onNewChat={() => setIsNewChatOpen(true)}
          floatingHeader={isFloatingNavbar}
        />

        <main className="flex-1 flex flex-col min-w-0 min-h-0 h-full bg-[var(--surface-canvas)] relative overflow-hidden [--mobile-dock-clearance:calc(3.75rem+max(0.75rem,env(safe-area-inset-bottom)))] sm:[--mobile-dock-clearance:0px]">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Open sidebar"
            title="Open sidebar"
            className={`hidden lg:flex absolute start-3 z-30 w-9 h-9 rounded-full bg-[var(--surface-canvas)] surface-card-interactive text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer items-center justify-center shrink-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] transition-[opacity,transform,box-shadow,background-color] motion-reduce:transition-none ${
              isFloatingNavbar ? "top-[4.125rem]" : "top-2.5"
            } ${
              !isOpen
                ? "opacity-100 scale-100 pointer-events-auto duration-(--drawer-close-dur) ease-(--drawer-ease) delay-100"
                : "opacity-0 scale-95 pointer-events-none duration-(--fade-out-dur) ease-(--fade-ease)"
            }`}
          >
            <PanelLeftOpen
              size={16}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
              className="rtl:-scale-x-100"
            />
          </button>

          {children}
        </main>
      </div>

      <NewChatDialog
        isOpen={isNewChatOpen}
        onClose={() => setIsNewChatOpen(false)}
        onSubmit={handleCreateChat}
      />
    </div>
  );
}

export function AppShell(props: AppShellProps) {
  return (
    <SidebarProvider>
      <ActiveOrgProvider activeOrg={props.activeOrg}>
        <AppShellContent {...props} />
      </ActiveOrgProvider>
    </SidebarProvider>
  );
}
