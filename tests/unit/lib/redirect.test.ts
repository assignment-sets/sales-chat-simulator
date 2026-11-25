import { describe, expect, it } from "vitest";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";

describe("sanitizeRelativeRedirect", () => {
  it("allows valid relative paths with query strings and hashes", () => {
    expect(sanitizeRelativeRedirect("/chats")).toBe("/chats");
    expect(sanitizeRelativeRedirect("/dashboard?tab=overview#top")).toBe(
      "/dashboard?tab=overview#top"
    );
    expect(sanitizeRelativeRedirect("/invite/token-123")).toBe("/invite/token-123");
    expect(sanitizeRelativeRedirect("  /chats/new  ")).toBe("/chats/new");
  });

  it("rejects protocol-relative URLs", () => {
    expect(sanitizeRelativeRedirect("//evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("///evil.com")).toBe("/chats");
  });

  it("rejects backslash-prefixed and backslash-containing URLs", () => {
    expect(sanitizeRelativeRedirect("/\\evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("\\/evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("\\\\evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("/chats\\evil")).toBe("/chats");
  });

  it("rejects absolute external URLs and non-http schemes", () => {
    expect(sanitizeRelativeRedirect("https://evil.com/phish")).toBe("/chats");
    expect(sanitizeRelativeRedirect("http://evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("javascript:alert(1)")).toBe("/chats");
    expect(sanitizeRelativeRedirect("data:text/html,<script>alert(1)</script>")).toBe("/chats");
  });

  it("rejects control characters and empty/nullish inputs", () => {
    expect(sanitizeRelativeRedirect("/\t/evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("/\n/evil.com")).toBe("/chats");
    expect(sanitizeRelativeRedirect("")).toBe("/chats");
    expect(sanitizeRelativeRedirect("   ")).toBe("/chats");
    expect(sanitizeRelativeRedirect(null)).toBe("/chats");
    expect(sanitizeRelativeRedirect(undefined)).toBe("/chats");
  });

  it("supports custom fallback values", () => {
    expect(sanitizeRelativeRedirect("/\\evil.com", "")).toBe("");
    expect(sanitizeRelativeRedirect("", "/dashboard")).toBe("/dashboard");
  });
});
