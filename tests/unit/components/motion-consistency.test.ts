import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Unified Application Motion Grammar", () => {
  it("defines canonical drawer, fade, modal, dropdown, and toast tokens with reduced-motion guards in app/transitions.css", () => {
    const css = readProjectFile("app/transitions.css");

    expect(css).toContain("--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);");
    expect(css).toContain("--fade-in-dur: 200ms;");
    expect(css).toContain("--fade-out-dur: 150ms;");
    expect(css).toContain("--drawer-open-dur: 400ms;");
    expect(css).toContain("--drawer-close-dur: 300ms;");
    expect(css).toContain("--drawer-scrim-in-dur: 300ms;");
    expect(css).toContain("--drawer-scrim-out-dur: 220ms;");
    expect(css).toContain("--toast-open-dur: 350ms;");
    expect(css).toContain("--toast-close-dur: 250ms;");
    expect(css).toContain("--modal-open-dur: 280ms;");
    expect(css).toContain("--modal-close-dur: 180ms;");
    expect(css).toContain("--dropdown-open-dur: 220ms;");
    expect(css).toContain("--dropdown-close-dur: 150ms;");
    expect(css).toContain(".t-fade-in");
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.t-fade-in/);
  });

  it("uses asymmetric drawer tokens and keeps the mobile sidebar solid while sliding", () => {
    const sidebarSrc = readProjectFile("components/layout/Sidebar.tsx");
    expect(sidebarSrc).toContain("duration-(--drawer-open-dur)");
    expect(sidebarSrc).toContain("duration-(--drawer-close-dur)");
    expect(sidebarSrc).toContain("duration-(--drawer-scrim-in-dur)");
    expect(sidebarSrc).toContain("duration-(--drawer-scrim-out-dur)");
    expect(sidebarSrc).toContain("ease-(--drawer-ease)");
    expect(sidebarSrc).toContain("lg:opacity-0");

    const chatHeaderSrc = readProjectFile("components/chat/ChatHeader.tsx");
    expect(chatHeaderSrc).toContain("ease-(--drawer-ease)");
    expect(chatHeaderSrc).toContain("duration-(--drawer-open-dur)");
    expect(chatHeaderSrc).toContain("duration-(--drawer-close-dur)");

    const appShellSrc = readProjectFile("components/layout/AppShell.tsx");
    expect(appShellSrc).toContain("duration-(--drawer-close-dur)");
    expect(appShellSrc).toContain("ease-(--drawer-ease)");
  });

  it("avoids transition-all and ad-hoc animate-in fade-in across standardized components", () => {
    const fadeFiles = [
      "components/chat/ChatInput.tsx",
      "components/chat/ChatMessageList.tsx",
      "components/chat/SimulationConclusionCard.tsx",
      "components/settings/WorkspaceMembersSection.tsx",
    ];

    for (const file of fadeFiles) {
      const src = readProjectFile(file);
      expect(src).not.toContain("animate-in");
    }

    expect(readProjectFile("components/chat/ChatInput.tsx")).toContain("t-fade-in");
    expect(readProjectFile("components/chat/ChatMessageList.tsx")).toContain("t-fade-in");
    expect(readProjectFile("components/chat/SimulationConclusionCard.tsx")).toContain("t-fade-in");

    const tierCardSrc = readProjectFile("components/pricing/PricingTierCard.tsx");
    expect(tierCardSrc).not.toContain("transition-all");

    const globalsCss = readProjectFile("app/globals.css");
    expect(globalsCss).toContain("var(--toast-open-dur)");
    expect(globalsCss).toContain("var(--toast-close-dur)");
    expect(globalsCss).toContain("var(--toast-ease)");
  });
});
