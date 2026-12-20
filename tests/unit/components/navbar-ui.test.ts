import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { Navbar, resolveNavbarMode } from "@/components/layout/Navbar";
import { resolveMobileDockTab } from "@/components/layout/MobileBottomDock";
import type { Organization, OrganizationMembership } from "@/lib/tenant";

let mockPathname = "/chats";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

const SAMPLE_ORG: Organization = {
  id: "org-1",
  name: "Acme Sales",
  slug: "acme-sales",
  plan_tier: "scale",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SAMPLE_MEMBERSHIPS: OrganizationMembership[] = [
  {
    id: "mem-1",
    organization_id: "org-1",
    user_id: "user-1",
    role: "owner",
    created_at: "2026-01-01T00:00:00Z",
    organization: SAMPLE_ORG,
  },
];

describe("Authenticated Navbar Polish & Primitives", () => {
  it("resolves active navbar mode cleanly across /chats, /dashboard, /pricing, and /settings", () => {
    expect(resolveNavbarMode("/chats", null, false)).toBe("practice");
    expect(resolveNavbarMode("/chats/123", null, false)).toBe("practice");
    expect(resolveNavbarMode("/dashboard", null, true)).toBe("dashboard");
    expect(resolveNavbarMode("/pricing", null, false)).toBeNull();
    expect(resolveNavbarMode("/settings", null, false)).toBeNull();
    expect(resolveNavbarMode("/pricing", "/dashboard", false)).toBe("dashboard");
    expect(resolveNavbarMode("/pricing", "/chats", false)).toBe("practice");
    expect(resolveNavbarMode(null, null, true)).toBe("dashboard");
    expect(resolveNavbarMode(null, null, false)).toBe("practice");
  });

  it("exports .t-dropdown and .t-tt transitions with reduced-motion guards", () => {
    const css = readProjectFile("app/transitions.css");
    expect(css).toContain(".t-dropdown");
    expect(css).toContain(".t-dropdown.is-open");
    expect(css).toContain(".t-dropdown.is-closing");
    expect(css).toContain(".t-tt");
    expect(css).toContain(".t-tt.t-tt--bottom");
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.t-dropdown/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.t-tt/);
  });

  it("enforces concentric surfaces, semantic tokens, logical properties, and mobile-safe rules", () => {
    const files = [
      "components/layout/Navbar.tsx",
      "components/layout/NavbarModeSwitcher.tsx",
      "components/layout/MobileBottomDock.tsx",
      "components/org/OrgSwitcher.tsx",
      "components/layout/UserProfileMenu.tsx",
      "components/ui/DropdownSurface.tsx",
    ];

    for (const file of files) {
      const src = readProjectFile(file);
      expect(src).not.toContain("100vw");
      expect(src).not.toContain("animate-in");
      expect(src).not.toContain("zoom-in-95");
    }

    const dropdownSrc = readProjectFile("components/ui/DropdownSurface.tsx");
    expect(dropdownSrc).toContain("overscroll-contain");
    expect(dropdownSrc).toContain("surface-elevated");
    expect(dropdownSrc).toContain("rounded-2xl p-1.5");

    const profileSrc = readProjectFile("components/layout/UserProfileMenu.tsx");
    expect(profileSrc).toContain("absoluteStrokeWidth");
    expect(profileSrc).toContain('"/settings"');
    expect(profileSrc).not.toContain("AccountSettingsModal");
    expect(profileSrc).toContain("group-hover:text-[var(--danger-text)]");

    const navbarSrc = readProjectFile("components/layout/Navbar.tsx");
    const headerMatch = navbarSrc.match(/<header[\s\S]*?>/);
    expect(headerMatch?.[0]).toBeDefined();
    expect(headerMatch?.[0]).not.toContain("backdrop-blur");
    expect(headerMatch?.[0]).toContain("bg-[var(--surface-canvas)]");
    expect(headerMatch?.[0]).toContain("border-transparent sm:border-[var(--border-subtle)]");
    expect(navbarSrc).not.toContain("app-glass-bar");

    const dockSrc = readProjectFile("components/layout/MobileBottomDock.tsx");
    expect(dockSrc).toContain("app-glass-pill");
    expect(dockSrc).toContain("./app-glass.css");

    const appGlassCss = readProjectFile("components/layout/app-glass.css");
    expect(appGlassCss).toContain(".app-glass-pill");
    expect(appGlassCss).toContain("backdrop-filter: blur(20px) saturate(165%)");

    const orgSrc = readProjectFile("components/org/OrgSwitcher.tsx");
    expect(orgSrc).toContain("overscroll-contain");
    expect(orgSrc).toContain("absoluteStrokeWidth");
    expect(orgSrc).toContain("CreateOrgDialog");
    expect(orgSrc).not.toContain("Team Dashboard");
    expect(orgSrc).not.toContain("Team Members");
    expect(orgSrc).not.toContain("Workspace Settings");
    expect(orgSrc).not.toContain("OrgMembersModal");
    expect(orgSrc).not.toContain("OrgSettingsModal");
  });

  it.each([
    ["/chats", true],
    ["/dashboard", true],
    ["/settings", true],
    ["/chats/123", false],
    ["/pricing", false],
  ] as const)("uses the expected mobile header on %s", (pathname, floats) => {
    mockPathname = pathname;
    const html = renderToString(
      React.createElement(Navbar, {
        userEmail: "rep@example.com",
        floating: pathname === "/chats",
        onToggleSidebar: pathname.startsWith("/chats") ? vi.fn() : undefined,
        activeOrg: SAMPLE_ORG,
        activeRole: "owner",
        organizations: SAMPLE_MEMBERSHIPS,
      })
    );
    const header = html.split("</header>")[0];
    expect(header.includes("max-sm:bg-transparent")).toBe(floats);
    expect(header.includes("max-sm:pointer-events-none")).toBe(floats);
    expect(header.includes(`<bdi>${SAMPLE_ORG.name}</bdi>`)).toBe(!floats);
    expect(html).toContain('aria-label="Mobile workspace navigation"');
    expect(html).toContain('class="sr-only">Workspaces</span>');
  });

  it("renders balanced 3-zone navbar + sleek multi-item mobile dock (4 items for owners, 3 for members) and stays neutral on pricing", () => {
    expect(resolveMobileDockTab("/chats", null, false)).toBe("practice");
    expect(resolveMobileDockTab("/chats/123", null, false)).toBe("practice");
    expect(resolveMobileDockTab("/dashboard", null, true)).toBe("dashboard");
    expect(resolveMobileDockTab("/settings", null, false)).toBe("settings");
    expect(resolveMobileDockTab("/pricing", null, false)).toBeNull();

    mockPathname = "/chats";
    const chatsWithSidebarToggleHtml = renderToString(
      React.createElement(Navbar, {
        userEmail: "rep@example.com",
        userName: "Jordan Lee",
        onToggleSidebar: () => {},
        isSidebarOpen: false,
        activeOrg: SAMPLE_ORG,
        activeRole: "owner",
        organizations: SAMPLE_MEMBERSHIPS,
        isDashboard: false,
      })
    );

    expect(chatsWithSidebarToggleHtml).toContain("Chat2Sell");
    expect(chatsWithSidebarToggleHtml).toContain("Acme Sales");
    expect(chatsWithSidebarToggleHtml).toContain("Practice");
    expect(chatsWithSidebarToggleHtml).toContain("Dashboard");
    expect(chatsWithSidebarToggleHtml).toContain('aria-selected="true"');
    expect(chatsWithSidebarToggleHtml).toContain('aria-label="Mobile workspace navigation"');
    expect(chatsWithSidebarToggleHtml).toContain("grid-cols-4");
    expect(chatsWithSidebarToggleHtml).not.toContain("w-[min(78%,20rem)]");
    expect(chatsWithSidebarToggleHtml).toContain("hidden sm:inline-flex");
    expect(chatsWithSidebarToggleHtml).toContain("t-tabs--dock");
    expect(chatsWithSidebarToggleHtml).toContain('class="sr-only">Practice</span>');
    expect(chatsWithSidebarToggleHtml).toContain('class="sr-only">Dashboard</span>');
    expect(chatsWithSidebarToggleHtml).toContain('class="sr-only">Workspaces</span>');
    expect(chatsWithSidebarToggleHtml).toContain('class="sr-only">Settings</span>');
    expect(chatsWithSidebarToggleHtml).toContain('aria-label="Open sidebar"');
    expect(chatsWithSidebarToggleHtml).toContain("surface-card-interactive");
    expect(chatsWithSidebarToggleHtml).toContain("rounded-full");

    const sidebarSrc = readProjectFile("components/layout/Sidebar.tsx");
    expect(sidebarSrc).toContain("inset-y-0");
    expect(sidebarSrc).toContain("h-dvh");
    expect(sidebarSrc).toContain("z-50");

    mockPathname = "/dashboard";
    const dashboardHtml = renderToString(
      React.createElement(Navbar, {
        userEmail: "rep@example.com",
        userName: "Jordan Lee",
        activeOrg: SAMPLE_ORG,
        activeRole: "owner",
        organizations: SAMPLE_MEMBERSHIPS,
        isDashboard: true,
      })
    );
    expect(dashboardHtml).toContain('aria-label="Chat2Sell Practice"');
    expect(dashboardHtml).not.toContain('aria-label="Open sidebar"');

    mockPathname = "/chats";
    const memberHtml = renderToString(
      React.createElement(Navbar, {
        userEmail: "member@example.com",
        userName: "Sam Rep",
        activeOrg: SAMPLE_ORG,
        activeRole: "member",
        organizations: SAMPLE_MEMBERSHIPS,
        isDashboard: false,
      })
    );

    expect(memberHtml).toContain('aria-label="Mobile workspace navigation"');
    expect(memberHtml).toContain("grid-cols-3");
    expect(memberHtml).toContain('class="sr-only">Workspaces</span>');
    expect(memberHtml).toContain('class="sr-only">Settings</span>');
    expect(memberHtml).not.toContain('class="sr-only">Dashboard</span>');

    mockPathname = "/pricing";
    const pricingHtml = renderToString(
      React.createElement(Navbar, {
        userEmail: "rep@example.com",
        userName: "Jordan Lee",
        activeOrg: SAMPLE_ORG,
        activeRole: "owner",
        organizations: SAMPLE_MEMBERSHIPS,
        isDashboard: false,
      })
    );

    expect(pricingHtml).not.toContain('aria-selected="true"');
  });
});
