import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261127120000_fix_security_audit_remaining_db_gaps.sql"
);

function extractFunctionBody(sql: string, signaturePrefix: string): string {
  const escaped = signaturePrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `create\\s+or\\s+replace\\s+function\\s+${escaped}[\\s\\S]*?\\$\\$[\\s\\S]*?\\$\\$;`,
    "i"
  );
  const match = sql.match(regex);
  if (!match) {
    throw new Error(`Could not find function matching ${signaturePrefix}`);
  }
  return match[0];
}

describe("Security audit remaining DB gaps migration", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  describe("Gap A: BEFORE INSERT chat sanitization (SECURITY INVOKER)", () => {
    const fnSql = extractFunctionBody(sql, "private.sanitize_chat_insert()");
    const quotaFnSql = extractFunctionBody(sql, "private.enforce_chat_monthly_quota()");

    it("defines private.sanitize_chat_insert as SECURITY INVOKER with empty search_path", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
    });

    it("forces server-managed fields and timestamps for non-privileged roles", () => {
      expect(fnSql).toMatch(
        /current_user\s+not\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
      expect(fnSql).toMatch(/NEW\.created_at\s*:=\s*now\(\)/i);
      expect(fnSql).toMatch(/NEW\.updated_at\s*:=\s*now\(\)/i);
      expect(fnSql).toMatch(/NEW\.tokens_used\s*:=\s*0/i);
      expect(fnSql).toMatch(/NEW\.score\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.evaluation_summary\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.ai_feedback\s*:=\s*null/i);
    });

    it("revokes direct EXECUTE and attaches trg_a_sanitize_chat_insert BEFORE INSERT on public.chats", () => {
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.sanitize_chat_insert\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
      expect(sql).toMatch(
        /create\s+trigger\s+trg_a_sanitize_chat_insert\s+before\s+insert\s+on\s+public\.chats\s+for\s+each\s+row\s+execute\s+function\s+private\.sanitize_chat_insert\(\)/i
      );
    });

    it("removes dead current_user branch from private.enforce_chat_monthly_quota while preserving quota lock and ledger", () => {
      expect(quotaFnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(quotaFnSql).not.toMatch(/current_user/i);
      expect(quotaFnSql).toMatch(/for\s+update/i);
      expect(quotaFnSql).toMatch(/private\.get_effective_org_plan_tier\(NEW\.organization_id\)/i);
      expect(quotaFnSql).toMatch(/insert\s+into\s+public\.organization_simulation_usage/i);
    });
  });

  describe("Gap B: BEFORE UPDATE chat immutability (SECURITY INVOKER)", () => {
    const fnSql = extractFunctionBody(sql, "private.prevent_chat_immutable_column_update()");

    it("defines private.prevent_chat_immutable_column_update as SECURITY INVOKER (never SECURITY DEFINER)", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
    });

    it("checks actual privileged roles including supabase_admin", () => {
      expect(fnSql).toMatch(
        /current_user\s+not\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
      expect(fnSql).toMatch(
        /current_user\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
    });

    it("preserves concluded simulation locks, auto-sync on archive, and immutability checks", () => {
      expect(fnSql).toMatch(
        /private\.is_simulation_concluded\(OLD\.status,\s*OLD\.evaluation_outcome\)/i
      );
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*'deal_won'/i);
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*'deal_lost'/i);
      expect(fnSql).toMatch(/NEW\.tokens_used\s+is\s+distinct\s+from\s+OLD\.tokens_used/i);
      expect(fnSql).toMatch(/NEW\.ai_feedback\s+is\s+distinct\s+from\s+OLD\.ai_feedback/i);
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.prevent_chat_immutable_column_update\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
    });
  });

  describe("Gap C: Functional RLS grant on private.get_effective_org_plan_tier", () => {
    it("grants EXECUTE on private.get_effective_org_plan_tier(uuid) to authenticated and service_role", () => {
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+private\.get_effective_org_plan_tier\(uuid\)\s+to\s+authenticated,\s*service_role;/i
      );
    });
  });

  describe("Gap D: Effective tier enforcement in private.enforce_team_seat_quota", () => {
    const fnSql = extractFunctionBody(sql, "private.enforce_team_seat_quota()");

    it("keeps SECURITY DEFINER + FOR UPDATE lock and derives org_tier via private.get_effective_org_plan_tier", () => {
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(/from\s+public\.organizations\s+where\s+id\s*=\s*NEW\.organization_id\s+for\s+update/i);
      expect(fnSql).toMatch(
        /org_tier\s*:=\s*private\.get_effective_org_plan_tier\(NEW\.organization_id\)/i
      );
    });
  });

  describe("Gap E: Verified email enforcement in public.accept_organization_invitation", () => {
    const fnSql = extractFunctionBody(sql, "public.accept_organization_invitation(invite_token text)");

    it("verifies email_confirmed_at is not null from auth.users before accepting invitation", () => {
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /select\s+lower\(trim\(email\)\),\s*email_confirmed_at\s+into\s+caller_email,\s*caller_email_confirmed_at\s+from\s+auth\.users\s+where\s+id\s*=\s*caller_id/i
      );
      expect(fnSql).toMatch(/if\s+caller_email_confirmed_at\s+is\s+null\s+then/i);
      expect(fnSql).toMatch(
        /raise\s+exception\s+'Email address must be verified before accepting an invitation'\s+using\s+errcode\s*=\s*'42501'/i
      );
      expect(fnSql).toMatch(/delete\s+from\s+public\.organization_invitations/i);
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+public\.accept_organization_invitation\(text\)\s+from\s+public,\s*anon;/i
      );
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+public\.accept_organization_invitation\(text\)\s+to\s+authenticated;/i
      );
    });
  });
});
