import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SessionList } from "@/components/dashboard/MemberSimulationsModal";
import { SessionTranscript, type PracticeSession } from "@/components/dashboard/SessionTranscript";

const session: PracticeSession = {
  id: "session-1",
  status: "ARCHIVED",
  product_name: "Travel insurance",
  product_description: "Annual plan for overseas travel",
  created_at: "2026-01-01T12:00:00Z",
  evaluation_outcome: "deal_won",
  score: 4,
  tokens_used: 0,
};

describe("Dashboard practice inspection", () => {
  it("exposes an accessible action for each session and distinguishes archived outcomes from ongoing practice", () => {
    const html = renderToStaticMarkup(React.createElement(SessionList, {
      simulations: [
        session,
        { ...session, id: "session-2", status: "ACTIVE", evaluation_outcome: null, score: null, tokens_used: null },
      ],
      onSelect: vi.fn(),
    }));
    expect(html.match(/<button /g)).toHaveLength(2);
    expect(html).toContain("View transcript for ");
    expect(html).toContain("Travel insurance");
    expect(html).toContain("Won");
    expect(html).toContain("Score 4/5");
    expect(html).toContain("0 tokens");
    expect(html).toContain("Active");
    expect(html).toContain("Unscored");
    expect(html).toContain("— tokens");
  });

  it("renders the transcript inline, read-only, with a closed scenario and escaped content", () => {
    const html = renderToStaticMarkup(React.createElement(SessionTranscript, {
      chat: session,
      messages: [
        { id: "a", role: "assistant", content: "Can we talk?", created_at: session.created_at, total_tokens: 5 },
        { id: "b", role: "user", content: "<b>Yes</b>", created_at: session.created_at, total_tokens: null },
      ],
    }));
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("<textarea");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/data-slot="collapsible-content"[^>]*inert=""/);
    expect(html).not.toContain(session.product_description);
    expect(html).toContain("2 messages");
    expect(html).toContain("AI customer");
    expect(html).toContain("5 tokens");
    expect(html).toContain("Sales rep");
    expect(html).toContain("&lt;b&gt;Yes&lt;/b&gt;");
  });

  it("shows a lost outcome in words and omits the disclosure when the pitch is absent", () => {
    const html = renderToStaticMarkup(React.createElement(SessionTranscript, {
      chat: { ...session, product_description: "", evaluation_outcome: "deal_lost", score: 1 },
      messages: [],
    }));
    expect(html).toContain(">Lost<");
    expect(html).not.toContain("Pitch and scenario");
    expect(html).not.toContain("aria-expanded");
  });

  it("distinguishes an empty session history from a session with no messages", () => {
    const list = renderToStaticMarkup(React.createElement(SessionList, { simulations: [], onSelect: vi.fn() }));
    const detail = renderToStaticMarkup(React.createElement(SessionTranscript, { chat: session, messages: [] }));
    expect(list).toContain("no practice sessions");
    expect(list).not.toContain("<button");
    expect(detail).toContain("No messages");
    expect(detail).toContain("Travel insurance");
  });
});
