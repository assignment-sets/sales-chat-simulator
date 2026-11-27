import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261127170000_medium_db_locks_rls_and_webhook_ordering.sql"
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

function extractCreatePolicyBody(sql: string, policyName: string, tableName: string): string {
  const escapedPolicy = policyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedTable = tableName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `create\\s+policy\\s+"${escapedPolicy}"\\s+on\\s+${escapedTable}[\\s\\S]*?;`,
    "i"
  );
  const match = sql.match(regex);
  if (!match) {
    throw new Error(`Could not find create policy "${policyName}" on ${tableName}`);
  }
  return match[0];
}

describe("Medium DB locks, plan-gated RLS, metadata immutability, and webhook ordering migration", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  it("wraps the migration in begin ... commit", () => {
    expect(sql).toMatch(/^\s*begin;/i);
    expect(sql).toMatch(/commit;\s*$/i);
  });

  describe("Medium #13: DB concurrency locks", () => {
    it("acquires pg_advisory_xact_lock in private.enforce_max_owned_orgs()", () => {
      const fnSql = extractFunctionBody(sql, "private.enforce_max_owned_orgs()");
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /perform\s+pg_advisory_xact_lock\(\s*hashtext\(\s*'max_owned_orgs'\s*\),\s*hashtext\(\s*NEW\.user_id::text\s*\)\s*\)/i
      );
      expect(fnSql).toMatch(/OrganizationLimitExceeded/i);
    });

    it("acquires pg_advisory_xact_lock in public.create_organization_with_owner(text, text)", () => {
      const fnSql = extractFunctionBody(
        sql,
        "public.create_organization_with_owner(\n  org_name text,\n  org_slug text\n)"
      );
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /perform\s+pg_advisory_xact_lock\(\s*hashtext\(\s*'max_owned_orgs'\s*\),\s*hashtext\(\s*caller_id::text\s*\)\s*\)/i
      );
      expect(fnSql).toMatch(/OrganizationLimitExceeded/i);
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+public\.create_organization_with_owner\(text,\s*text\)\s+to\s+authenticated;/i
      );
    });

    it("locks parent public.chats row FOR UPDATE in private.enforce_max_user_turns_per_chat()", () => {
      const fnSql = extractFunctionBody(sql, "private.enforce_max_user_turns_per_chat()");
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /perform\s+1\s+from\s+public\.chats\s+where\s+id\s*=\s*NEW\.chat_id\s+for\s+update/i
      );
      expect(fnSql).toMatch(/TurnLimitExceeded/i);
    });

    it("locks organization and member rows FOR UPDATE and verifies FOUND in public.transfer_organization_ownership(uuid, uuid)", () => {
      const fnSql = extractFunctionBody(
        sql,
        "public.transfer_organization_ownership(\n  target_org_id uuid,\n  new_owner_user_id uuid\n)"
      );
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /perform\s+1\s+from\s+public\.organizations\s+where\s+id\s*=\s*target_org_id\s+for\s+update/i
      );
      expect(fnSql).toMatch(
        /from\s+public\.organization_members\s+where\s+organization_id\s*=\s*target_org_id\s+and\s+user_id\s*=\s*caller_id\s+for\s+update/i
      );
      expect(fnSql).toMatch(
        /from\s+public\.organization_members\s+where\s+organization_id\s*=\s*target_org_id\s+and\s+user_id\s*=\s*new_owner_user_id\s+for\s+update/i
      );
      expect(fnSql).toMatch(/if\s+not\s+found\s+then/i);
      expect(fnSql).toMatch(/update\s+public\.organizations\s+set\s+created_by\s*=\s*new_owner_user_id/i);
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+public\.transfer_organization_ownership\(uuid,\s*uuid\)\s+to\s+authenticated;/i
      );
    });
  });

  describe("Medium #14: Plan-gated public.chats UPDATE and DELETE RLS", () => {
    it("gates non-author owner/admin UPDATE on public.chats to effective ('team', 'scale') plan tiers", () => {
      expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Authors or org admins can update chats"\s+on\s+public\.chats;/i);
      const policySql = extractCreatePolicyBody(
        sql,
        "Authors or org admins can update chats",
        "public.chats"
      );
      expect(policySql).toMatch(/for\s+update/i);
      expect(policySql).toMatch(/using\s*\(/i);
      expect(policySql).toMatch(/with\s+check\s*\(/i);
      const tierChecks = policySql.match(
        /private\.get_effective_org_plan_tier\(chats\.organization_id\)\s+in\s*\(\s*'team'\s*,\s*'scale'\s*\)/gi
      );
      expect(tierChecks).toHaveLength(2);
    });

    it("gates non-author owner/admin DELETE on public.chats to effective ('team', 'scale') plan tiers", () => {
      expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Authors or org admins can delete chats"\s+on\s+public\.chats;/i);
      const policySql = extractCreatePolicyBody(
        sql,
        "Authors or org admins can delete chats",
        "public.chats"
      );
      expect(policySql).toMatch(/for\s+delete/i);
      expect(policySql).toMatch(
        /private\.get_effective_org_plan_tier\(chats\.organization_id\)\s+in\s*\(\s*'team'\s*,\s*'scale'\s*\)/i
      );
    });
  });

  describe("Medium #15 (DB): Concluded chat metadata lock", () => {
    const fnSql = extractFunctionBody(sql, "private.prevent_chat_immutable_column_update()");

    it("preserves SECURITY INVOKER and all prior immutability checks", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(/private\.is_simulation_concluded\(OLD\.status,\s*OLD\.evaluation_outcome\)/i);
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*'deal_won'/i);
      expect(fnSql).toMatch(/NEW\.evaluation_outcome\s*:=\s*'deal_lost'/i);
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.prevent_chat_immutable_column_update\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
    });

    it("blocks product_name and product_description updates on concluded chats with 42501", () => {
      expect(fnSql).toMatch(/NEW\.product_name\s+is\s+distinct\s+from\s+OLD\.product_name/i);
      expect(fnSql).toMatch(/NEW\.product_description\s+is\s+distinct\s+from\s+OLD\.product_description/i);
      expect(fnSql).toMatch(
        /raise\s+exception\s+'Forbidden:\s+Concluded simulation metadata cannot be modified'\s+using\s+errcode\s*=\s*'42501'/i
      );
    });
  });

  describe("Medium #12 (DB): Webhook ordering column", () => {
    it("adds last_webhook_timestamp timestamptz column to public.dodo_subscriptions", () => {
      expect(sql).toMatch(
        /alter\s+table\s+public\.dodo_subscriptions\s+add\s+column\s+if\s+not\s+exists\s+last_webhook_timestamp\s+timestamptz;/i
      );
    });
  });
});
