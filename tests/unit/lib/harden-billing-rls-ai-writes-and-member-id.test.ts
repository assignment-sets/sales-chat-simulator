import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261201150000_harden_billing_rls_ai_writes_and_member_id.sql"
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

describe("20261201150000_harden_billing_rls_ai_writes_and_member_id migration", () => {
  const rawSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  it("#1 creates partial unique index on public.organizations(dodo_customer_id)", () => {
    expect(sql).toMatch(
      /create\s+unique\s+index\s+if\s+not\s+exists\s+idx_organizations_dodo_customer_id_unique\s+on\s+public\.organizations\s*\(\s*dodo_customer_id\s*\)\s+where\s+dodo_customer_id\s+is\s+not\s+null;/i
    );
  });

  it("#3a forces server-generated chats.id on non-privileged INSERT and blocks chats.id mutation on UPDATE", () => {
    const insertFn = extractFunctionBody(sql, "private.sanitize_chat_insert()");
    expect(insertFn).toMatch(/\bsecurity\s+invoker\b/i);
    expect(insertFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(insertFn).toMatch(/coalesce\(\s*(?:\(\s*select\s+auth\.role\(\)\s*\)|auth\.role\(\))\s*,\s*''\s*\)\s+not\s+in\s*\(\s*'service_role'\s*,\s*'supabase_admin'\s*\)/i);
    expect(insertFn).toMatch(/current_user\s+not\s+in\s*\(\s*'postgres'\s*,\s*'supabase_admin'\s*,\s*'service_role'\s*\)/i);
    expect(insertFn).toMatch(/NEW\.id\s*:=\s*gen_random_uuid\(\)/i);
    expect(insertFn).toMatch(/NEW\.status\s*:=\s*'ACTIVE'/i);

    const updateFn = extractFunctionBody(sql, "private.prevent_chat_immutable_column_update()");
    expect(updateFn).toMatch(/\bsecurity\s+invoker\b/i);
    expect(updateFn).toMatch(/NEW\.id\s+is\s+distinct\s+from\s+OLD\.id/i);
    expect(updateFn).toMatch(/errcode\s*=\s*'42501'/i);
  });

  it("#3b defines service_role-only transactional AI write RPCs with FOR UPDATE locks", () => {
    const replyFn = extractFunctionBody(sql, "public.persist_ai_reply_messages(");
    expect(replyFn).toMatch(/\bsecurity\s+definer\b/i);
    expect(replyFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(replyFn).toMatch(/returns\s+table\s*\(\s*id\s+uuid,\s*role\s+text,\s*content\s+text,\s*created_at\s+timestamptz\s*\)/i);
    expect(replyFn).toMatch(/for\s+update/i);
    expect(replyFn).toMatch(/'ChatNotFound'[\s\S]*?'P0002'/i);
    expect(replyFn).toMatch(/'SimulationArchived'[\s\S]*?'42501'/i);
    expect(replyFn).toMatch(/'SimulationConcluded'[\s\S]*?'42501'/i);
    expect(replyFn).toMatch(/'MembershipRevoked'[\s\S]*?'42501'/i);

    const evalFn = extractFunctionBody(sql, "public.persist_ai_chat_evaluation(");
    expect(evalFn).toMatch(/\bsecurity\s+definer\b/i);
    expect(evalFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(evalFn).toMatch(/returns\s+boolean/i);
    expect(evalFn).toMatch(/for\s+update/i);
    expect(evalFn).toMatch(/'ChatNotFound'[\s\S]*?'P0002'/i);
    expect(evalFn).toMatch(/'MembershipRevoked'[\s\S]*?'42501'/i);

    const feedbackFn = extractFunctionBody(sql, "public.persist_ai_chat_feedback(");
    expect(feedbackFn).toMatch(/\bsecurity\s+definer\b/i);
    expect(feedbackFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(feedbackFn).toMatch(/returns\s+boolean/i);
    expect(feedbackFn).toMatch(/for\s+update/i);
    expect(feedbackFn).toMatch(/'ChatNotFound'[\s\S]*?'P0002'/i);
    expect(feedbackFn).toMatch(/'MembershipRevoked'[\s\S]*?'42501'/i);
    expect(feedbackFn).toMatch(/'InsufficientPermissions'[\s\S]*?'42501'/i);

    expect(sql).toMatch(
      /revoke\s+execute\s+on\s+function\s+public\.persist_ai_reply_messages\(uuid,\s*uuid,\s*uuid,\s*jsonb\)\s+from\s+public,\s*anon,\s*authenticated;/i
    );
    expect(sql).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.persist_ai_reply_messages\(uuid,\s*uuid,\s*uuid,\s*jsonb\)\s+to\s+service_role;/i
    );
    expect(sql).toMatch(
      /revoke\s+execute\s+on\s+function\s+public\.persist_ai_chat_evaluation\(uuid,\s*uuid,\s*uuid,\s*integer,\s*text,\s*jsonb,\s*text\)\s+from\s+public,\s*anon,\s*authenticated;/i
    );
    expect(sql).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.persist_ai_chat_evaluation\(uuid,\s*uuid,\s*uuid,\s*integer,\s*text,\s*jsonb,\s*text\)\s+to\s+service_role;/i
    );
    expect(sql).toMatch(
      /revoke\s+execute\s+on\s+function\s+public\.persist_ai_chat_feedback\(uuid,\s*uuid,\s*uuid,\s*text\)\s+from\s+public,\s*anon,\s*authenticated;/i
    );
    expect(sql).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.persist_ai_chat_feedback\(uuid,\s*uuid,\s*uuid,\s*text\)\s+to\s+service_role;/i
    );
  });

  it("#4 restricts billing RLS to owners/admins and exposes minimal entitlement RPCs", () => {
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Organization members can read subscriptions"\s+on\s+public\.dodo_subscriptions;/i);
    expect(sql).toMatch(/create\s+policy\s+"Org owners and admins can read subscriptions"\s+on\s+public\.dodo_subscriptions\s+for\s+select\s+to\s+authenticated\s+using\s*\(\s*private\.get_user_org_role\(organization_id,\s*\(\s*select\s+auth\.uid\(\)\s*\)\)\s+in\s*\(\s*'owner'\s*,\s*'admin'\s*\)\s*\)/i);
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Organization members can read payments"\s+on\s+public\.dodo_payments;/i);
    expect(sql).toMatch(/create\s+policy\s+"Org owners and admins can read payments"\s+on\s+public\.dodo_payments\s+for\s+select\s+to\s+authenticated\s+using\s*\(\s*private\.get_user_org_role\(organization_id,\s*\(\s*select\s+auth\.uid\(\)\s*\)\)\s+in\s*\(\s*'owner'\s*,\s*'admin'\s*\)\s*\)/i);

    const singleEntFn = extractFunctionBody(sql, "public.get_org_effective_entitlement(");
    expect(singleEntFn).toMatch(/\bsecurity\s+definer\b/i);
    expect(singleEntFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(singleEntFn).toMatch(/private\.is_org_member\(p_org_id,\s*\(\s*select\s+auth\.uid\(\)\s*\)\)/i);
    expect(singleEntFn).toMatch(/private\.get_effective_org_plan_tier\(p_org_id\)/i);

    const myEntFn = extractFunctionBody(sql, "public.get_my_org_entitlements()");
    expect(myEntFn).toMatch(/\bsecurity\s+definer\b/i);
    expect(myEntFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(myEntFn).toMatch(/om\.user_id\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)/i);
    expect(myEntFn).toMatch(/private\.get_effective_org_plan_tier\(om\.organization_id\)/i);

    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+public\.get_org_effective_entitlement\(uuid\)\s+from\s+public,\s*anon;/i);
    expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+public\.get_org_effective_entitlement\(uuid\)\s+to\s+authenticated;/i);
    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+public\.get_my_org_entitlements\(\)\s+from\s+public,\s*anon;/i);
    expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+public\.get_my_org_entitlements\(\)\s+to\s+authenticated;/i);
  });

  it("#5 blocks mutation of organization_members.id in private.prevent_org_member_identity_mutation", () => {
    const memberFn = extractFunctionBody(sql, "private.prevent_org_member_identity_mutation()");
    expect(memberFn).toMatch(/\bsecurity\s+invoker\b/i);
    expect(memberFn).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(memberFn).toMatch(/NEW\.id\s+is\s+distinct\s+from\s+OLD\.id/i);
    expect(memberFn).toMatch(/NEW\.organization_id\s+is\s+distinct\s+from\s+OLD\.organization_id/i);
    expect(memberFn).toMatch(/NEW\.user_id\s+is\s+distinct\s+from\s+OLD\.user_id/i);
    expect(memberFn).toMatch(/NEW\.created_at\s+is\s+distinct\s+from\s+OLD\.created_at/i);
    expect(memberFn).toMatch(/errcode\s*=\s*'42501'/i);
  });
});
