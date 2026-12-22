"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NewChatDialog } from "@/components/chat/NewChatDialog";
import { PracticeScenarioCard } from "@/components/chat/PracticeScenarioCard";
import { useActiveOrg } from "@/components/layout/ActiveOrgContext";
import { HeroStaggerIntro } from "@/components/landing/HeroStaggerIntro";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { EmberCtaButton } from "@/components/ui/EmberCtaButton";
import { MessageSquarePlus } from "lucide-react";

interface PracticePreset {
  id: string;
  title: string;
  objection: string;
  productName: string;
  productDescription: string;
}

const PRACTICE_PRESETS: PracticePreset[] = [
  {
    id: "enterprise-security",
    title: "Security review",
    objection: "How do I know this will pass our security review?",
    productName: "FortressGuard SOC-2 Automation",
    productDescription:
      "Enterprise SOC-2 Type II automation software ($24k/year). Skeptical CISO is worried about questionnaire burden, vendor lock-in, and audit failure risks.",
  },
  {
    id: "budget-cfo",
    title: "Proving ROI",
    objection: "Why should we pay for this when spreadsheets work?",
    productName: "GrowthWave Modern CRM",
    productDescription:
      "Collaborative sales CRM at $99/seat/mo. Buyer is a frugal Ops Director concerned about switching costs from spreadsheets and demanding payback within 90 days.",
  },
  {
    id: "inbound-discovery",
    title: "Inbound discovery",
    objection: "Can AI handle our support volume without hurting quality?",
    productName: "OmniDesk AI Support Agent",
    productDescription:
      "Tier-1 ticket deflection platform for high-growth support teams. Prospect receives 40k monthly tickets and doubts AI accuracy without hurting CSAT scores.",
  },
];

export default function ChatsIndexPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<PracticePreset | null>(null);
  const router = useRouter();
  const { activeOrg, ensureActiveOrg } = useActiveOrg();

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
    setIsDialogOpen(false);
    router.push(`/chats/${chat.id}`);
    router.refresh();
  };

  return (
    <div className="relative sm:mt-14 flex min-h-0 flex-1 flex-col [font-family:var(--font-public-sans)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_42%,var(--accent-surface-wash),transparent_68%)]"
      />
      <SubtleGridPattern />
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-[calc(5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+var(--mobile-dock-clearance))] sm:px-7 sm:py-10">
        <div className="@container mx-auto my-auto w-full max-w-[60rem]">
          <HeroStaggerIntro>
            <div className="mb-6 text-center @sm:mb-10">
              <h1 className="t-stagger-line public-heading text-[clamp(1.875rem,6cqw,3.25rem)] leading-[1.08] font-semibold tracking-[-0.045em]">
                <span className="sm:hidden">What will you practice?</span>
                <span className="hidden sm:inline">What would you like to practice?</span>
              </h1>
              <p className="t-stagger-line t-stagger-line--2 mx-auto mt-3 mb-5 max-w-[34ch] text-balance text-sm text-[var(--ink-secondary)] @sm:max-w-none @sm:text-base">
                Choose a scenario or practice with your own product.
              </p>
              <div className="t-stagger-line t-stagger-line--3">
                <EmberCtaButton
                  onClick={handleOpenBlank}
                  aria-keyshortcuts="N"
                  showChevron={false}
                  leadingIcon={<MessageSquarePlus size={17} aria-hidden="true" />}
                >
                  New practice session
                  <kbd aria-hidden="true" className="ms-3 hidden rounded border border-current/40 px-1.5 font-mono text-xs sm:pointer-fine:inline-block">
                    N
                  </kbd>
                </EmberCtaButton>
              </div>
            </div>
            <div className="t-stagger-line t-stagger-line--4">
              <div className="mx-auto grid max-w-xl gap-3 @min-[42rem]:max-w-none @min-[42rem]:grid-cols-3 @min-[54rem]:gap-5">
                {PRACTICE_PRESETS.map((preset, index) => (
                  <PracticeScenarioCard
                    key={preset.id}
                    index={index}
                    title={preset.title}
                    objection={preset.objection}
                    onSelect={() => handleLaunchPreset(preset)}
                  />
                ))}
              </div>
            </div>
          </HeroStaggerIntro>
        </div>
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
