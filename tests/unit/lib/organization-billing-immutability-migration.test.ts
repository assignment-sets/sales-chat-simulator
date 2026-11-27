import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261126190000_lock_organization_billing_and_insert_rls.sql"
);

describe("Step 22 migration: lock organization billing columns and direct INSERT RLS", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  it("drops the direct PostgREST INSERT policy on public.organizations", () => {
    expect(sql).toMatch(
      /drop\s+policy\s+if\s+exists\s+"Authenticated users can create organizations"\s+on\s+public\.organizations;/i
    );
  });

  it("defines private.prevent_direct_plan_tier_update as SECURITY INVOKER (never SECURITY DEFINER)", () => {
    expect(sql).toMatch(
      /create\s+or\s+replace\s+function\s+private\.prevent_direct_plan_tier_update\(\)/i
    );
    expect(sql).toMatch(/\bsecurity\s+invoker\b/i);
    expect(sql).not.toMatch(/\bsecurity\s+definer\b/i);
    expect(sql).toMatch(/set\s+search_path\s*=\s*''/i);
  });

  it("guards plan_tier, dodo_customer_id, and dodo_subscription_id on both INSERT and UPDATE", () => {
    expect(sql).toMatch(/if\s+TG_OP\s*=\s*'INSERT'\s+then/i);
    expect(sql).toMatch(/NEW\.plan_tier\s+is\s+distinct\s+from\s+'starter'/i);
    expect(sql).toMatch(/NEW\.dodo_customer_id\s+is\s+not\s+null/i);
    expect(sql).toMatch(/NEW\.dodo_subscription_id\s+is\s+not\s+null/i);

    expect(sql).toMatch(/if\s+TG_OP\s*=\s*'UPDATE'\s+then/i);
    expect(sql).toMatch(/NEW\.plan_tier\s+is\s+distinct\s+from\s+OLD\.plan_tier/i);
    expect(sql).toMatch(
      /NEW\.dodo_customer_id\s+is\s+distinct\s+from\s+OLD\.dodo_customer_id/i
    );
    expect(sql).toMatch(
      /NEW\.dodo_subscription_id\s+is\s+distinct\s+from\s+OLD\.dodo_subscription_id/i
    );
  });

  it("attaches trg_prevent_direct_plan_tier_update BEFORE INSERT OR UPDATE on public.organizations", () => {
    expect(sql).toMatch(
      /create\s+trigger\s+trg_prevent_direct_plan_tier_update\s+before\s+insert\s+or\s+update\s+on\s+public\.organizations/i
    );
  });

  it("revokes direct EXECUTE on the trigger function from public, anon, and authenticated", () => {
    expect(sql).toMatch(
      /revoke\s+execute\s+on\s+function\s+private\.prevent_direct_plan_tier_update\(\)\s+from\s+public,\s*anon,\s*authenticated;/i
    );
  });
});
