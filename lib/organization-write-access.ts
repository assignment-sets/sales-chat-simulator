import type { SupabaseClient } from "@supabase/supabase-js";
import { forbidden, internalError } from "@/lib/api-response";
import type { Database } from "@/types/database";

export async function requireOrganizationWriteAccess(
  supabase: SupabaseClient<Database>,
  organizationId: string
) {
  const { data, error } = await supabase.rpc("can_write_organization", {
    target_org_id: organizationId,
  });
  if (error || data === null) {
    return internalError("Failed to verify workspace write access", error, "can_write_organization");
  }
  return data ? null : forbidden("Your seat is read-only in this workspace.");
}
