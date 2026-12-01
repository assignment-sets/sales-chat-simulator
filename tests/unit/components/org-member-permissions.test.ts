import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrgMembersModal } from "@/components/org/OrgMembersModal";
import type { Organization, OrgRole } from "@/lib/tenant";

const state = vi.hoisted(() => ({ index: 0, values: [] as unknown[] }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    const index = state.index++;
    return index < state.values.length ? [state.values[index], vi.fn()] : actual.useState(initial);
  } };
});
vi.mock("@/lib/hooks/useFocusTrap", () => ({ useFocusTrap: () => ({ containerRef: { current: null }, handleBackdropClick: vi.fn() }) }));
const organization = { id: "org", name: "Workspace", plan_tier: "team" } as Organization;
function render(role: OrgRole) {
  state.index = 0;
  state.values = [
    [
      { id: "peer-admin", user_id: "peer", role: "admin", email: "peer@example.test" },
      { id: "ordinary", user_id: "member", role: "member", email: "member@example.test" },
      { id: "self", user_id: "caller", role, email: "self@example.test" },
    ],
    [
      { id: "admin-invite", email: "admin-invite@example.test", role: "admin" },
      { id: "member-invite", email: "member-invite@example.test", role: "member" },
    ], 5, "caller", false,
  ];
  return renderToStaticMarkup(React.createElement(OrgMembersModal, { isOpen: true, onClose: vi.fn(), organization, userRole: role }));
}

beforeEach(() => { state.index = 0; state.values = []; });
describe("member controls follow owner-only admin management", () => {
  it("does not offer admin invitations to admins", () => {
    expect(render("admin")).not.toContain('<option value="admin">Admin</option>');
  });
  it("hides peer-admin removal while preserving ordinary removal and self-leave", () => {
    const html = render("admin");
    expect(html.match(/title="Remove member"/g)).toHaveLength(1);
    expect(html).toContain('title="Leave organization"');
  });
  it("does not let admins resend or revoke admin invitations", () => {
    const html = render("admin");
    expect(html).not.toContain('aria-label="Resend invitation for admin-invite@example.test"');
    expect(html).not.toContain('aria-label="Revoke invitation for admin-invite@example.test"');
    expect(html).toContain('aria-label="Resend invitation for member-invite@example.test"');
  });
  it("retains owner admin-management controls", () => {
    const html = render("owner");
    expect(html).toContain('<option value="admin">Admin</option>');
    expect(html).toContain('aria-label="Resend invitation for admin-invite@example.test"');
    expect(html).toContain('aria-label="Revoke invitation for admin-invite@example.test"');
  });
});
