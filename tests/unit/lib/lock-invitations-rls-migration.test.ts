import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const MIGRATION_PATH = path.join(
  MIGRATIONS_DIR,
  "20261127160100_lock_invitations_rls.sql"
);

describe("High #4 migration: lock public.organization_invitations RLS", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  it("wraps policy changes in an explicit transaction", () => {
    expect(sql).toMatch(/^\s*begin;/i);
    expect(sql).toMatch(/commit;\s*$/i);
  });

  it("drops permissive FOR ALL, INSERT, UPDATE, and shared SELECT policies on public.organization_invitations", () => {
    for (const policyName of [
      "Owners can manage invitations",
      "Admins can insert member invitations",
      "Admins can update member invitations",
      "Owners and admins can view invitations",
    ]) {
      const escaped = policyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(sql).toMatch(
        new RegExp(
          `drop\\s+policy\\s+(?:if\\s+exists\\s+)?"${escaped}"\\s+on\\s+public\\.organization_invitations;`,
          "i"
        )
      );
    }
  });

  it("creates owner-only SELECT policy for all invitations", () => {
    expect(sql).toMatch(
      /create\s+policy\s+"Owners can view all invitations"\s+on\s+public\.organization_invitations\s+for\s+select\s+to\s+authenticated\s+using\s*\(\s*private\.get_user_org_role\(organization_id,\s*\(select\s+auth\.uid\(\)\)\)\s*=\s*'owner'\s*\);/i
    );
  });

  it("creates admin SELECT policy scoped strictly to member invitations", () => {
    expect(sql).toMatch(
      /create\s+policy\s+"Admins can view member invitations"\s+on\s+public\.organization_invitations\s+for\s+select\s+to\s+authenticated\s+using\s*\(\s*private\.get_user_org_role\(organization_id,\s*\(select\s+auth\.uid\(\)\)\)\s*=\s*'admin'\s+and\s+role\s*=\s*'member'\s*\);/i
    );
  });

  it("creates owner DELETE policy on public.organization_invitations", () => {
    expect(sql).toMatch(
      /create\s+policy\s+"Owners can remove invitations"\s+on\s+public\.organization_invitations\s+for\s+delete\s+to\s+authenticated\s+using\s*\(\s*private\.get_user_org_role\(organization_id,\s*\(select\s+auth\.uid\(\)\)\)\s*=\s*'owner'\s*\);/i
    );
  });

  it("does not define any INSERT, UPDATE, or FOR ALL policy on public.organization_invitations", () => {
    expect(sql).not.toMatch(
      /create\s+policy\s+"[^"]+"\s+on\s+public\.organization_invitations\s+for\s+(?:insert|update|all)\b/i
    );
  });

  it("leaves no active INSERT, UPDATE, or FOR ALL policy across the full migration chain", () => {
    const activePolicies = new Map<string, string>();
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const content = fs
        .readFileSync(path.join(MIGRATIONS_DIR, file), "utf8")
        .replace(/--.*$/gm, "");

      const dropRegex =
        /drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"\s+on\s+public\.organization_invitations\s*;/gi;
      for (const match of content.matchAll(dropRegex)) {
        activePolicies.delete(match[1]);
      }

      const createRegex =
        /create\s+policy\s+"([^"]+)"\s+on\s+public\.organization_invitations\s+for\s+(select|insert|update|delete|all)\b/gi;
      for (const match of content.matchAll(createRegex)) {
        activePolicies.set(match[1], match[2].toLowerCase());
      }
    }

    expect(Array.from(activePolicies.entries())).toEqual([
      ["Admins can remove member invitations", "delete"],
      ["Owners can view all invitations", "select"],
      ["Admins can view member invitations", "select"],
      ["Owners can remove invitations", "delete"],
    ]);
  });
});
