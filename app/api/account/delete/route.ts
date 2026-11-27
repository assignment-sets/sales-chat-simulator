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
import { ACTIVE_ORG_COOKIE_NAME, INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";
import { invalidate } from "@/lib/cache";
import {
  dashboardKey,
  pricingKey,
  memberChatsKey,
  transcriptKey,
} from "@/lib/cache/keys";

export const dynamic = "force-dynamic";

const SOLE_OWNER_PREFIX = "SOLE_OWNER_CONFLICT:";
const PERMANENT_BAN_DURATION = "876000h";
const DELETE_USER_MAX_ATTEMPTS = 3;
const DELETE_USER_RETRY_DELAY_MS = 100;

async function deleteAuthUserWithRetry(
  adminClient: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  userId: string
): Promise<{ error: Error | { message?: string } | null }> {
  let lastError: Error | { message?: string } | null = null;

  for (let attempt = 1; attempt <= DELETE_USER_MAX_ATTEMPTS; attempt++) {
    try {
      const { error } = await adminClient.auth.admin.deleteUser(userId);
      if (!error) {
        return { error: null };
      }
      lastError = error;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    if (attempt < DELETE_USER_MAX_ATTEMPTS) {
      await new Promise((resolve) =>
        setTimeout(resolve, DELETE_USER_RETRY_DELAY_MS * attempt)
      );
    }
  }

  return { error: lastError };
}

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
    // 1. Disable/ban the auth user before destructive DB cleanup so the user cannot
    //    keep interacting with deleted tenant state if a later step fails.
    const { error: banError } = await adminClient.auth.admin.updateUserById(
      user.id,
      { ban_duration: PERMANENT_BAN_DURATION }
    );

    if (banError) {
      return internalError(
        "Failed to suspend user account prior to deletion",
        banError,
        "POST /api/account/delete:banUser"
      );
    }

    // 2. Atomically lock orgs, enforce sole-owner guardrails, delete sole-member orgs,
    //    and clean up pending invitations addressed to user.email
    const { data: prepData, error: prepError } = await adminClient.rpc(
      "prepare_account_deletion",
      {
        target_user_id: user.id,
        target_email: user.email ?? null,
      }
    );

    if (prepError) {
      // Best-effort rollback of the ban since prepare_account_deletion rolled back cleanly
      try {
        await adminClient.auth.admin.updateUserById(user.id, {
          ban_duration: "none",
        });
      } catch {
        // Ignore rollback failure so original error is returned
      }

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

    // 3. Delete Supabase Auth record via admin client with bounded retries
    const { error: deleteUserError } = await deleteAuthUserWithRetry(
      adminClient,
      user.id
    );

    if (deleteUserError) {
      return internalError(
        "Failed to delete user account",
        deleteUserError,
        "POST /api/account/delete:deleteUser"
      );
    }

    // 4. Invalidate caches for all affected organizations and user chats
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

    // 5. Terminate active session and clear active org + invite intent cookies
    await supabase.auth.signOut();
    try {
      const cookieStore = await cookies();
      cookieStore.delete(ACTIVE_ORG_COOKIE_NAME);
      cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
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
