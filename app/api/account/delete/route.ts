import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import {
  apiSuccess,
  badRequest,
  unauthorized,
  internalError,
} from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ACTIVE_ORG_COOKIE_NAME } from "@/lib/tenant";
import { invalidate } from "@/lib/cache";
import {
  dashboardKey,
  pricingKey,
  memberChatsKey,
  transcriptKey,
} from "@/lib/cache/keys";

export const dynamic = "force-dynamic";

const SOLE_OWNER_PREFIX = "SOLE_OWNER_CONFLICT:";

interface PrepareAccountDeletionResult {
  all_org_ids?: string[];
  sole_org_ids?: string[];
  user_chats?: Array<{ id?: string; organization_id?: string | null }>;
}

export async function POST(req: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized("Authentication required to delete account");
  }

  // Rate limit: 3 delete attempts per user per hour
  const rateLimitResult = await enforceRateLimit(
    "account.delete.user",
    `u:${user.id}`
  );
  if (!rateLimitResult.ok) {
    return rateLimitResult.response;
  }

  // Parse and validate safety confirmation body
  let body: { confirmation?: string } = {};
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (body.confirmation !== "DELETE") {
    return badRequest("Confirmation string 'DELETE' is required");
  }

  // Fail fast before any DB or cache mutations if service-role admin client is unavailable
  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return internalError(
      "Admin client unavailable for account deletion",
      null,
      "POST /api/account/delete:missingAdmin"
    );
  }

  try {
    // 1. Atomically lock orgs, enforce sole-owner guardrails, delete sole-member orgs,
    //    and clean up pending invitations addressed to user.email
    const { data: prepData, error: prepError } = await adminClient.rpc(
      "prepare_account_deletion",
      {
        target_user_id: user.id,
        target_email: user.email ?? null,
      }
    );

    if (prepError) {
      const msg = prepError.message || "";
      if (msg.startsWith(SOLE_OWNER_PREFIX)) {
        const orgName =
          msg.slice(SOLE_OWNER_PREFIX.length).trim() || "your organization";
        return badRequest(
          `You are the sole owner of organization '${orgName}'. Please transfer ownership to another team member or remove all members before deleting your account.`
        );
      }

      return internalError(
        "Failed to verify and clean up organizations for account deletion",
        prepError,
        "POST /api/account/delete:prepare"
      );
    }

    // 2. Delete Supabase Auth record via admin client
    const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(
      user.id
    );

    if (deleteUserError) {
      return internalError(
        "Failed to delete user account",
        deleteUserError,
        "POST /api/account/delete:deleteUser"
      );
    }

    // 3. Invalidate caches for all affected organizations and user chats
    const prep = (prepData || {}) as PrepareAccountDeletionResult;
    const allUserOrgIds = Array.isArray(prep.all_org_ids)
      ? prep.all_org_ids
      : [];
    const userChats = Array.isArray(prep.user_chats) ? prep.user_chats : [];

    const cacheKeysToInvalidate: string[] = [];
    for (const orgId of allUserOrgIds) {
      cacheKeysToInvalidate.push(dashboardKey(orgId));
      cacheKeysToInvalidate.push(pricingKey(orgId));
      cacheKeysToInvalidate.push(memberChatsKey(orgId, user.id));
    }

    for (const chat of userChats) {
      if (chat.id && chat.organization_id) {
        cacheKeysToInvalidate.push(
          transcriptKey(chat.organization_id, chat.id)
        );
      }
    }

    if (cacheKeysToInvalidate.length > 0) {
      await invalidate(...cacheKeysToInvalidate);
    }

    // 4. Terminate active session and clear active org cookie
    await supabase.auth.signOut();
    try {
      const cookieStore = await cookies();
      cookieStore.delete(ACTIVE_ORG_COOKIE_NAME);
    } catch {
      // In case cookie mutation in route context is restricted
    }

    return apiSuccess({
      success: true,
      message: "Account successfully deleted",
    });
  } catch (err) {
    return internalError(
      "Failed to process account deletion",
      err,
      "POST /api/account/delete"
    );
  }
}
