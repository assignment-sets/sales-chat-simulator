import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { Modal } from "@/components/ui/Modal";
import { ModalTabPanels } from "@/components/ui/ModalTabPanels";
import { AccountSettingsModal } from "@/components/layout/AccountSettingsModal";
import { OrgSettingsModal } from "@/components/org/OrgSettingsModal";
import { CreateOrgDialog } from "@/components/org/CreateOrgDialog";
import { OrgMembersModal } from "@/components/org/OrgMembersModal";
import { NewChatDialog } from "@/components/chat/NewChatDialog";
import { RenameChatModal } from "@/components/chat/RenameChatModal";
import { DetailedFeedbackModal } from "@/components/chat/DetailedFeedbackModal";
import { MemberSimulationsModal } from "@/components/dashboard/MemberSimulationsModal";
import type { Organization } from "@/lib/tenant";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const sampleOrg: Organization = {
  id: "org-1",
  name: "Acme Sales",
  slug: "acme-sales",
  plan_tier: "scale",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("Shared Modal primitive", () => {
  it("renders nothing when isOpen is false", () => {
    const html = renderToString(
      React.createElement(Modal, {
        isOpen: false,
        onClose: vi.fn(),
        title: "Hidden Modal",
        children: React.createElement("div", null, "Body"),
      })
    );
    expect(html).toBe("");
  });

  it("enforces auto and fixedHeight size tiers, t-modal motion, surface-modal, and overscroll-contain", () => {
    const autoTiers = [
      { size: "sm" as const, expectedW: "max-w-[440px]", expectedH: "max-h-[min(85dvh,520px)]" },
      { size: "md" as const, expectedW: "max-w-[560px]", expectedH: "max-h-[min(85dvh,600px)]" },
      { size: "lg" as const, expectedW: "max-w-[660px]", expectedH: "max-h-[min(84dvh,640px)]" },
      { size: "xl" as const, expectedW: "max-w-[768px]", expectedH: "max-h-[min(85dvh,680px)]" },
    ];

    for (const { size, expectedW, expectedH } of autoTiers) {
      const html = renderToString(
        React.createElement(Modal, {
          isOpen: true,
          onClose: vi.fn(),
          size,
          title: `Modal ${size}`,
          description: "Subtitle",
          showEscHint: true,
          footer: React.createElement("button", { type: "button" }, "Done"),
          children: React.createElement("p", null, "Scrollable content"),
        })
      );

      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain("t-modal-backdrop");
      expect(html).toContain("t-modal");
      expect(html).toContain("surface-modal");
      expect(html).toContain(expectedW);
      expect(html).toContain(expectedH);
      expect(html).toContain("overscroll-contain");
      expect(html).toContain("modal-scroll");
      expect(html).toContain("Esc");
      expect(html).toContain("Done");
    }

    const fixedTiers = [
      { size: "sm" as const, expectedW: "max-w-[440px]", expectedH: "h-[min(80dvh,460px)]" },
      { size: "md" as const, expectedW: "max-w-[560px]", expectedH: "h-[min(82dvh,560px)]" },
      { size: "lg" as const, expectedW: "max-w-[660px]", expectedH: "h-[min(82dvh,600px)]" },
      { size: "xl" as const, expectedW: "max-w-[768px]", expectedH: "h-[min(85dvh,660px)]" },
    ];

    for (const { size, expectedW, expectedH } of fixedTiers) {
      const html = renderToString(
        React.createElement(Modal, {
          isOpen: true,
          onClose: vi.fn(),
          size,
          fixedHeight: true,
          bodyPadding: "none",
          bodySurface: "tinted",
          title: `Fixed ${size}`,
          children: React.createElement(ModalTabPanels, {
            activeTab: "a",
            tabs: [
              { value: "a", content: React.createElement("p", null, "Tab A") },
              { value: "b", content: React.createElement("p", null, "Tab B") },
            ],
          }),
        })
      );

      expect(html).toContain(expectedW);
      expect(html).toContain(expectedH);
      expect(html).toContain("t-page-slide");
      expect(html).toContain('data-page-pos="active"');
      expect(html).toContain('data-page-pos="after"');
      expect(html).toContain("inert");
    }
  });
});

describe("Application modals on shared Modal shell", () => {
  it("renders AccountSettingsModal with fixed md tier, sliding tabs, and ModalTabPanels", () => {
    const html = renderToString(
      React.createElement(AccountSettingsModal, {
        isOpen: true,
        onClose: vi.fn(),
        userEmail: "rep@acme.com",
        userName: "Alex Morgan",
      })
    );

    expect(html).toContain("Account Settings");
    expect(html).toContain("max-w-[560px]");
    expect(html).toContain("h-[min(82dvh,560px)]");
    expect(html).toContain("t-tabs");
    expect(html).toContain("t-tab");
    expect(html).toContain("t-page-slide");
    expect(html).toContain("Security");
    expect(html).toContain("Privacy &amp; Data");
  });

  it("renders OrgSettingsModal with fixed md tier and General / Danger Zone tabs", () => {
    const html = renderToString(
      React.createElement(OrgSettingsModal, {
        isOpen: true,
        onClose: vi.fn(),
        organization: sampleOrg,
        userRole: "owner",
        totalWorkspacesCount: 2,
      })
    );

    expect(html).toContain("Workspace Settings");
    expect(html).toContain("max-w-[560px]");
    expect(html).toContain("h-[min(82dvh,560px)]");
    expect(html).toContain("t-tabs");
    expect(html).toContain("t-page-slide");
    expect(html).toContain("General");
    expect(html).toContain("Danger Zone");
  });

  it("renders CreateOrgDialog, OrgMembersModal, NewChatDialog, RenameChatModal, DetailedFeedbackModal, and MemberSimulationsModal cleanly", () => {
    const createHtml = renderToString(
      React.createElement(CreateOrgDialog, { isOpen: true, onClose: vi.fn() })
    );
    expect(createHtml).toContain("New Organization");
    expect(createHtml).toContain("max-w-[440px]");
    expect(createHtml).toContain("Esc");

    const membersHtml = renderToString(
      React.createElement(OrgMembersModal, {
        isOpen: true,
        onClose: vi.fn(),
        organization: sampleOrg,
        userRole: "owner",
      })
    );
    expect(membersHtml).toContain("Team Members");
    expect(membersHtml).toContain("max-w-[560px]");
    expect(membersHtml).toContain("h-[min(82dvh,560px)]");

    const newChatHtml = renderToString(
      React.createElement(NewChatDialog, {
        isOpen: true,
        onClose: vi.fn(),
        onSubmit: vi.fn(),
      })
    );
    expect(newChatHtml).toContain("New Simulation");
    expect(newChatHtml).toContain("max-w-[560px]");

    const renameHtml = renderToString(
      React.createElement(RenameChatModal, {
        isOpen: true,
        onClose: vi.fn(),
        chatId: "c1",
        initialProductName: "CRM Pitch",
      })
    );
    expect(renameHtml).toContain("Edit Simulation");
    expect(renameHtml).toContain("max-w-[560px]");

    const feedbackHtml = renderToString(
      React.createElement(DetailedFeedbackModal, {
        isOpen: true,
        onClose: vi.fn(),
        chatId: "c1",
        initialFeedback: "## Executive Summary\nSolid discovery.\n\n## Turn-by-Turn Moments\n1. **Turn 1**: \"Hello\" — **Issue**: Too brief. **Recommended Phrasing**: \"Hi there, thanks for joining.\"\n\n## Key Takeaways\n- **Ask early**: Probe budget sooner.",
      })
    );
    expect(feedbackHtml).toContain("Coaching Breakdown");
    expect(feedbackHtml).toContain("max-w-[768px]");
    expect(feedbackHtml).toContain("h-[min(85dvh,660px)]");
    expect(feedbackHtml).toContain("Based on conversation transcript");

    const simsHtml = renderToString(
      React.createElement(MemberSimulationsModal, {
        isOpen: true,
        onClose: vi.fn(),
        userId: "u1",
        userEmail: "rep@acme.com",
      })
    );
    expect(simsHtml).toContain("Practice sessions");
    expect(simsHtml).toContain("max-w-[660px]");
    expect(simsHtml).toContain("h-[min(82dvh,600px)]");
  });
});
