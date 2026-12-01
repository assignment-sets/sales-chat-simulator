import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261201120000_low_db_hardening_and_rpc_locks.sql"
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

describe("Low DB hardening, column immutability, RPC lock, and past_due parity migration", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  it("wraps the migration in begin ... commit", () => {
    expect(sql).toMatch(/^\s*begin;/i);
    expect(sql).toMatch(/commit;\s*$/i);
  });

  describe("#21: organizations.created_by and created_at immutability", () => {
    const fnSql = extractFunctionBody(sql, "private.prevent_direct_plan_tier_update()");

    it("keeps SECURITY INVOKER, empty search_path, and revoked direct execute", () => {
      expect(fnSql).toMatch(/\bsecurity\s+invoker\b/i);
      expect(fnSql).not.toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.prevent_direct_plan_tier_update\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
    });

    it("preserves INSERT/UPDATE billing guards and rejects created_by/created_at updates with 42501", () => {
      expect(fnSql).toMatch(/if\s+TG_OP\s*=\s*'INSERT'\s+then/i);
      expect(fnSql).toMatch(/elsif\s+TG_OP\s*=\s*'UPDATE'\s+then/i);
      expect(fnSql).toMatch(/NEW\.plan_tier\s+is\s+distinct\s+from\s+OLD\.plan_tier/i);
      expect(fnSql).toMatch(/NEW\.created_by\s+is\s+distinct\s+from\s+OLD\.created_by/i);
      expect(fnSql).toMatch(/NEW\.created_at\s+is\s+distinct\s+from\s+OLD\.created_at/i);
      expect(fnSql).toMatch(/errcode\s*=\s*'42501'/i);
    });
  });

  describe("#26: get_invitation_by_token service_role lock", () => {
    it("revokes execute from public, anon, authenticated and grants exclusively to service_role", () => {
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+public\.get_invitation_by_token\(text\)\s+from\s+public,\s*anon,\s*authenticated;/i
      );
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+public\.get_invitation_by_token\(text\)\s+to\s+service_role;/i
      );
    });
  });

  describe("#23: Postgres past_due parity in private.get_effective_org_plan_tier(uuid)", () => {
    const fnSql = extractFunctionBody(sql, "private.get_effective_org_plan_tier(target_org_id uuid)");

    it("requires non-null future current_period_end for past_due subscriptions", () => {
      expect(fnSql).toMatch(/\bsecurity\s+definer\b/i);
      expect(fnSql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(fnSql).toMatch(
        /if\s+sub_row\.status\s*=\s*'past_due'\s+and\s+sub_row\.current_period_end\s+is\s+not\s+null\s+and\s+sub_row\.current_period_end\s*>\s*now\(\)\s+then/i
      );
      expect(fnSql).not.toMatch(/current_period_end\s+is\s+null\s+or/i);
    });

    it("preserves existing grants/revokes on private.get_effective_org_plan_tier(uuid)", () => {
      expect(sql).toMatch(
        /revoke\s+execute\s+on\s+function\s+private\.get_effective_org_plan_tier\(uuid\)\s+from\s+public,\s*anon;/i
      );
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+private\.get_effective_org_plan_tier\(uuid\)\s+to\s+authenticated,\s*service_role;/i
      );
    });
  });
});
