import React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import {
  SettingsView,
  resolveSettingsSection,
} from "@/components/settings/SettingsView";
import type { Organization } from "@/lib/tenant";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const SAMPLE_ORG: Organization = {
  id: "org-1",
  name: "Acme Sales",
  slug: "acme-sales",
  plan_tier: "team",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("Dedicated Settings Page", () => {
  it("resolves valid sections and safely falls back when workspace is absent or query is invalid", () => {
    expect(resolveSettingsSection("security", true)).toBe("security");
    expect(resolveSettingsSection("privacy", true)).toBe("privacy");
    expect(resolveSettingsSection("workspace", true)).toBe("workspace");
    expect(resolveSettingsSection("members", true)).toBe("members");
    expect(resolveSettingsSection("workspace", false)).toBe("security");
    expect(resolveSettingsSection("members", false)).toBe("security");
    expect(resolveSettingsSection("unknown", true)).toBe("security");
    expect(resolveSettingsSection(undefined, true)).toBe("security");
  });

  it("renders Profile & Security by default with all navigation groups and password indicator when unset", () => {
    const html = renderToString(
      React.createElement(SettingsView, {
        userId: "user-1",
        userEmail: "alex@acme.com",
        userName: "Alex Morgan",
        hasPassword: false,
        organization: SAMPLE_ORG,
        userRole: "owner",
        totalWorkspacesCount: 2,
      })
    );

    expect(html).toContain("Settings");
    expect(html).toContain("Back to practice");
    expect(html).toContain("Profile &amp; Security");
    expect(html).toContain("Privacy &amp; Data");
    expect(html).toContain("General &amp; Billing");
    expect(html).toContain("Team Members");
    expect(html).toContain("Plans &amp; Pricing");
    expect(html).toContain("Set a password");
    expect(html).toContain("Not set");
    expect(html).toContain("Alex Morgan");
  });

  it("renders Privacy & Data section when requested via initialSection", () => {
    const html = renderToString(
      React.createElement(SettingsView, {
        userId: "user-1",
        userEmail: "alex@acme.com",
        userName: "Alex Morgan",
        hasPassword: true,
        organization: SAMPLE_ORG,
        userRole: "owner",
        totalWorkspacesCount: 2,
        initialSection: "privacy",
      })
    );

    expect(html).toContain("Data portability (GDPR Art. 20)");
    expect(html).toContain("Export all data");
    expect(html).toContain("Delete account");
  });

  it("renders Workspace General section with owner delete controls vs member leave controls", () => {
    const ownerHtml = renderToString(
      React.createElement(SettingsView, {
        userId: "user-1",
        userEmail: "alex@acme.com",
        userName: "Alex Morgan",
        hasPassword: true,
        organization: SAMPLE_ORG,
        userRole: "owner",
        totalWorkspacesCount: 2,
        initialSection: "workspace",
      })
    );
    expect(ownerHtml).toContain("Workspace General");
    expect(ownerHtml).toContain("Manage subscription &amp; invoices");
    expect(ownerHtml).toContain("Delete workspace");
    expect(ownerHtml).not.toContain("Leave workspace");

    const memberHtml = renderToString(
      React.createElement(SettingsView, {
        userId: "user-2",
        userEmail: "rep@acme.com",
        userName: "Sam Rep",
        hasPassword: true,
        organization: SAMPLE_ORG,
        userRole: "member",
        totalWorkspacesCount: 2,
        initialSection: "workspace",
      })
    );
    expect(memberHtml).toContain("Leave workspace");
    expect(memberHtml).toContain(
      "Only workspace owners and admins can edit the workspace name."
    );
    expect(memberHtml).not.toContain("Delete workspace");
  });

  it("renders Team Members section when requested via initialSection", () => {
    const html = renderToString(
      React.createElement(SettingsView, {
        userId: "user-1",
        userEmail: "alex@acme.com",
        userName: "Alex Morgan",
        hasPassword: true,
        organization: SAMPLE_ORG,
        userRole: "owner",
        totalWorkspacesCount: 2,
        initialSection: "members",
      })
    );

    expect(html).toContain("Invite a teammate");
    expect(html).toContain("Acme Sales");
  });
});
