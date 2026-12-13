import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DashboardMemberSummary } from "@/app/api/dashboard/route";
import { TeamMembers, filterMembers } from "@/components/dashboard/TeamMembers";

const rep: DashboardMemberSummary = {
  userId: "u1",
  fullName: "Alex Rivera",
  email: "sales@example.com",
  role: "member",
  joinedAt: "2026-01-01T12:00:00Z",
  simulationsCount: 5,
  messagesCount: 28,
  tokensUsed: 123456789,
  winRate: 0,
  avgScore: 3.5,
  lastActiveAt: "2026-12-04T12:00:00Z",
};

const admin: DashboardMemberSummary = {
  ...rep,
  userId: "u2",
  fullName: "Sam Taylor",
  email: "sam@example.com",
  role: "admin",
  simulationsCount: 0,
  messagesCount: 0,
  tokensUsed: 0,
  winRate: null,
  avgScore: null,
  lastActiveAt: null,
};

function renderMembers(members: DashboardMemberSummary[]) {
  return renderToStaticMarkup(createElement(TeamMembers, { members, onSelectMember: vi.fn() }));
}

describe("Team members", () => {
  it.each([
    ["  RiVeR ", [rep]],
    ["SALES@", [rep]],
    ["Admin", [admin]],
    ["   ", [rep, admin]],
    ["unknown", []],
  ] as const)("filters by name, email or role for %j", (query, expected) => {
    expect(filterMembers([rep, admin], query)).toEqual(expected);
  });

  it("renders accessible search and disclosure controls, retaining zero wins and token precision", () => {
    const html = renderMembers([rep]);
    expect(html).toContain('aria-label="Search members"');
    expect(html).toContain('aria-label="Details for Alex Rivera"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/data-slot="collapsible-content"[^>]*inert=""/);
    expect(html).toContain("0%");
    expect(html).toContain("3.5 / 5");
    expect(html).toContain(rep.tokensUsed.toLocaleString());
    expect(html).not.toContain('disabled=""');
  });

  it("disables inspection in both layouts and distinguishes absent evaluations from zero", () => {
    const html = renderMembers([admin]);
    const inspect = html.match(/<button[^>]*aria-label="Inspect Sam Taylor"[^>]*>/g) ?? [];
    expect(inspect).toHaveLength(2);
    for (const button of inspect) expect(button).toContain('disabled=""');
    expect(html).toContain("No activity yet");
    expect(html).toContain("—");
    expect(html).not.toContain("0%");
    expect(html).not.toContain("0 / 5");
  });

  it("shows an empty state instead of an empty table when the team has no members", () => {
    const html = renderMembers([]);
    expect(html).toContain("No team members yet");
    expect(html).not.toContain("<table");
  });
});
