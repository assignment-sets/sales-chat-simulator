"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NewChatDialog } from "@/components/chat/NewChatDialog";
import { PracticeScenarioCard } from "@/components/chat/PracticeScenarioCard";
import { useActiveOrg } from "@/components/layout/ActiveOrgContext";
import { HeroStaggerIntro } from "@/components/landing/HeroStaggerIntro";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { EmberCtaButton } from "@/components/ui/EmberCtaButton";
import {
  MessageSquarePlus,
  ShieldCheck,
  TrendingUp,
  Headphones,
} from "lucide-react";

interface PracticePreset {
  id: string;
  index: string;
  shortcutKey: string;
  tag: string;
  title: string;
  subtitle: string;
  productName: string;
  productDescription: string;
  icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    absoluteStrokeWidth?: boolean;
    className?: string;
  }>;
}

const PRACTICE_PRESETS: PracticePreset[] = [
  {
    id: "enterprise-security",
    index: "01",
    shortcutKey: "1",
    tag: "Enterprise · Compliance",
    title: "Security & Compliance Gatekeeper",
    subtitle: "Overcome infosec & compliance objections when pitching to a skeptical CISO.",
    productName: "FortressGuard SOC-2 Automation",
    productDescription:
      "Enterprise SOC-2 Type II automation software ($24k/year). Skeptical CISO is worried about questionnaire burden, vendor lock-in, and audit failure risks.",
    icon: ShieldCheck,
  },
  {
    id: "budget-cfo",
    index: "02",
    shortcutKey: "2",
    tag: "Pricing · ROI Defense",
    title: "Budget-Constrained Finance Lead",
    subtitle: "Defend premium pricing and demonstrate quantifiable payback against spreadsheet inertia.",
    productName: "GrowthWave Modern CRM",
    productDescription:
      "Collaborative sales CRM at $99/seat/mo. Buyer is a frugal Ops Director concerned about switching costs from spreadsheets and demanding payback within 90 days.",
    icon: TrendingUp,
  },
  {
    id: "inbound-discovery",
    index: "03",
    shortcutKey: "3",
    tag: "Discovery · Qualification",
    title: "First-Call Inbound Discovery",
    subtitle: "Uncover latent pain points and qualify decision authority under tough questioning.",
    productName: "OmniDesk AI Support Agent",
    productDescription:
      "Tier-1 ticket deflection platform for high-growth support teams. Prospect receives 40k monthly tickets and doubts AI accuracy without hurting CSAT scores.",
    icon: Headphones,
  },
];

const CARD_STAGGER_CLASSES = [
  "t-stagger-line--4",
  "t-stagger-line--5",
  "t-stagger-line--6",
] as const;

export default function ChatsIndexPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<PracticePreset | null>(null);
  const router = useRouter();
  const { activeOrg } = useActiveOrg();

  // Keyboard shortcuts: 'n' for custom practice, '1'-'3' for quick-launching curated scenarios
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName.toLowerCase();
      if (
        activeTag === "input" ||
        activeTag === "textarea" ||
        activeTag === "select" ||
        activeEl?.isContentEditable ||
        isDialogOpen
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setSelectedPreset(null);
        setIsDialogOpen(true);
        return;
      }

      if (e.key === "1" || e.key === "2" || e.key === "3") {
        const preset = PRACTICE_PRESETS[Number(e.key) - 1];
        if (preset) {
          e.preventDefault();
          setSelectedPreset(preset);
          setIsDialogOpen(true);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDialogOpen]);

  const handleLaunchPreset = (preset: PracticePreset) => {
    setSelectedPreset(preset);
    setIsDialogOpen(true);
  };

  const handleOpenBlank = () => {
    setSelectedPreset(null);
    setIsDialogOpen(true);
  };

  const handleCreateChat = async (data: {
    productName: string;
    productDescription: string;
  }) => {
    if (!activeOrg?.id) {
      throw new Error("Active workspace not loaded. Please refresh and try again.");
    }

    const res = await fetch("/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: activeOrg.id,
        product_name: data.productName,
        product_description: data.productDescription,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to create simulation");
    }

    const { chat } = await res.json();
    setIsDialogOpen(false);
    router.push(`/chats/${chat.id}`);
    router.refresh();
  };

  return (
    <div className="landing-hero-wash relative flex-1 overflow-y-auto min-h-0 px-4 pt-[calc(3.5rem+1.25rem)] pb-[calc(1.5rem+var(--mobile-dock-clearance,0px))] sm:px-10 sm:pb-10 sm:pt-[calc(3.5rem+2rem)] lg:px-12 lg:pb-12 lg:pt-[calc(3.5rem+2rem)] flex flex-col items-center [font-family:var(--font-public-sans)]">
      <SubtleGridPattern />

      <div className="relative w-full max-w-4xl py-2 sm:py-6 my-auto">
        <HeroStaggerIntro>
          {/* Workspace Hub Header */}
          <div className="text-center max-w-2xl mx-auto mb-9 sm:mb-12">
            <h1 className="t-stagger-line t-stagger-line--1 public-heading text-[36px] sm:text-[48px] xl:text-[54px] font-semibold tracking-[-0.03em] leading-[1.05] text-[var(--ink-primary)] mb-4">
              Sales Chat Simulator
            </h1>
            <p className="t-stagger-line t-stagger-line--2 public-prose text-[16px] sm:text-[17px] leading-[1.6] text-[var(--ink-secondary)] max-w-[46ch] mx-auto mb-7">
              Choose a high-stakes objection scenario below to jump straight in, or start a custom practice session from scratch.
            </p>

            <div className="t-stagger-line t-stagger-line--3">
              <EmberCtaButton
                variant="accent"
                size="lg"
                onClick={handleOpenBlank}
                leadingIcon={
                  <MessageSquarePlus
                    size={16}
                    strokeWidth={2}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="shrink-0"
                  />
                }
              >
                New Practice Session
              </EmberCtaButton>
            </div>
          </div>

          {/* 3 Curated Practice Scenario Cards */}
          <div>
            <div className="t-stagger-line t-stagger-line--4 mb-3.5 px-0.5">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                  Curated scenarios
                </span>
                <span className="text-[12px] font-mono tabular-nums text-[var(--ink-muted)]">
                  3 archetypes
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 md:[&:has(button:hover)_button:not(:hover)]:opacity-75">
              {PRACTICE_PRESETS.map((preset, idx) => (
                <div
                  key={preset.id}
                  className={`t-stagger-line ${CARD_STAGGER_CLASSES[idx]} h-full min-w-0`}
                >
                  <PracticeScenarioCard
                    index={preset.index}
                    shortcutKey={preset.shortcutKey}
                    category={preset.tag}
                    title={preset.title}
                    subtitle={preset.subtitle}
                    icon={preset.icon}
                    onSelect={() => handleLaunchPreset(preset)}
                  />
                </div>
              ))}
            </div>

            {/* Quiet Productivity Keyboard Hints */}
            <div className="t-stagger-line t-stagger-line--6 mt-8">
              <div className="hidden sm:flex items-center justify-center gap-6 text-[12px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] font-mono text-[11px] leading-none shadow-[0_1px_0_var(--border-default)]">
                    N
                  </kbd>
                  New custom session
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] font-mono text-[11px] leading-none shadow-[0_1px_0_var(--border-default)]">
                    1
                  </kbd>
                  <span aria-hidden="true">–</span>
                  <kbd className="px-1.5 py-0.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] font-mono text-[11px] leading-none shadow-[0_1px_0_var(--border-default)]">
                    3
                  </kbd>
                  Quick-launch scenario
                </span>
              </div>
            </div>
          </div>
        </HeroStaggerIntro>
      </div>

      <NewChatDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onSubmit={handleCreateChat}
        initialProductName={selectedPreset?.productName || ""}
        initialProductDescription={selectedPreset?.productDescription || ""}
      />
    </div>
  );
}
