import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261127160000_harden_members_messages_and_chat_insert.sql"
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

function extractAlterPolicyBody(sql: string, policyName: string, tableName: string): string {
  const escapedPolicy = policyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedTable = tableName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `alter\\s+policy\\s+"${escapedPolicy}"\\s+on\\s+${escapedTable}[\\s\\S]*?;`,
    "i"
  );
  const match = sql.match(regex);
  if (!match) {
    throw new Error(`Could not find alter policy "${policyName}" on ${tableName}`);
  }
  return match[0];
}

describe("Harden members, messages, and chat insert migration", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  describe("High #1: public.organization_members identity immutability", () => {
    const fnSql = extractFunctionBody(sql, "private.prevent_org_member_identity_mutation()");

    it("defines private.prevent_org_member_identity_mutation as SECURITY INVOKER with empty search_path", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
    });

    it("blocks mutations to organization_id, user_id, and created_at for non-privileged callers with 42501", () => {
      expect(fnSql).toMatch(
        /current_user\s+not\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
      expect(fnSql).toMatch(/NEW\.organization_id\s+is\s+distinct\s+from\s+OLD\.organization_id/i);
      expect(fnSql).toMatch(/NEW\.user_id\s+is\s+distinct\s+from\s+OLD\.user_id/i);
      expect(fnSql).toMatch(/NEW\.created_at\s+is\s+distinct\s+from\s+OLD\.created_at/i);
      expect(fnSql).toMatch(
        /raise\s+exception\s+'Forbidden:\s+Membership identity columns \(organization_id, user_id, created_at\) are immutable'\s+using\s+errcode\s*=\s*'42501'/i
      );
    });

    it("revokes EXECUTE and attaches trg_prevent_org_member_identity_mutation BEFORE UPDATE", () => {
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.prevent_org_member_identity_mutation\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
      expect(sql).toMatch(
        /create\s+trigger\s+trg_prevent_org_member_identity_mutation\s+before\s+update\s+on\s+public\.organization_members\s+for\s+each\s+row\s+execute\s+function\s+private\.prevent_org_member_identity_mutation\(\)/i
      );
    });
  });

  describe("High #2: public.messages user-only INSERT RLS and sanitization trigger", () => {
    const policySql = extractAlterPolicyBody(
      sql,
      "Org members can insert messages",
      "public.messages"
    );
    const fnSql = extractFunctionBody(sql, "private.sanitize_message_insert()");

    it("restricts INSERT RLS policy to role = 'user' while preserving existing tenant and lifecycle checks", () => {
      expect(policySql).toMatch(/user_id\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)/i);
      expect(policySql).toMatch(/\band\s+role\s*=\s*'user'/i);
      expect(policySql).toMatch(/c\.user_id\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)/i);
      expect(policySql).toMatch(
        /private\.is_org_member\(c\.organization_id,\s*\(\s*select\s+auth\.uid\(\)\s*\)\)/i
      );
      expect(policySql).toMatch(/c\.status\s*<>\s*'ARCHIVED'/i);
      expect(policySql).toMatch(
        /not\s+private\.is_simulation_concluded\(c\.status,\s*c\.evaluation_outcome\)/i
      );
    });

    it("defines private.sanitize_message_insert as SECURITY INVOKER enforcing user-only direct inserts and zeroed tokens", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /current_user\s+not\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
      expect(fnSql).toMatch(/if\s+NEW\.role\s+is\s+distinct\s+from\s+'user'\s+then/i);
      expect(fnSql).toMatch(
        /raise\s+exception\s+'Forbidden:\s+Only user messages may be inserted directly'\s+using\s+errcode\s*=\s*'42501'/i
      );
      expect(fnSql).toMatch(/NEW\.prompt_tokens\s*:=\s*0/i);
      expect(fnSql).toMatch(/NEW\.completion_tokens\s*:=\s*0/i);
      expect(fnSql).toMatch(/NEW\.total_tokens\s*:=\s*0/i);
      expect(fnSql).toMatch(/NEW\.created_at\s*:=\s*now\(\)/i);
    });

    it("revokes EXECUTE and attaches trg_a_sanitize_message_insert BEFORE INSERT on public.messages", () => {
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.sanitize_message_insert\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
      expect(sql).toMatch(
        /create\s+trigger\s+trg_a_sanitize_message_insert\s+before\s+insert\s+on\s+public\.messages\s+for\s+each\s+row\s+execute\s+function\s+private\.sanitize_message_insert\(\)/i
      );
    });
  });

  describe("High #3: public.chats status forced to ACTIVE on non-privileged INSERT", () => {
    const fnSql = extractFunctionBody(sql, "private.sanitize_chat_insert()");

    it("preserves prior chat sanitization and forces NEW.status := 'ACTIVE' for non-privileged callers", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /current_user\s+not\s+in\s*\(\s*'service_role'\s*,\s*'postgres'\s*,\s*'supabase_admin'\s*\)/i
      );
      expect(fnSql).toMatch(/NEW\.created_at\s*:=\s*now\(\)/i);
      expect(fnSql).toMatch(/NEW\.updated_at\s*:=\s*now\(\)/i);
      expect(fnSql).toMatch(/NEW\.status\s*:=\s*'ACTIVE'/i);
      expect(fnSql).toMatch(/NEW\.tokens_used\s*:=\s*0/i);
      expect(fnSql).toMatch(/NEW\.score\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.evaluation_summary\s*:=\s*null/i);
      expect(fnSql).toMatch(/NEW\.ai_feedback\s*:=\s*null/i);
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.sanitize_chat_insert\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
    });
  });
});
