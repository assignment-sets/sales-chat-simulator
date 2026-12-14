import { cache } from "react";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { getActiveOrganization } from "@/lib/tenant";

/**
 * Per-request deduplicated session lookup for Server Components.
 * Uses React's `cache()` strictly in memory for the lifetime of a single RSC render pass.
 */
export const getRequestSession = cache(async () => {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const resolvedUser = authError || !user ? null : user;
  const userName =
    (resolvedUser?.user_metadata?.full_name as string) ||
    (resolvedUser?.user_metadata?.name as string) ||
    undefined;

  return {
    supabase,
    user: resolvedUser,
    userName,
    authError,
  };
});

/**
 * Per-request deduplicated session + active organization context lookup for Server Components.
 * Short-circuits without calling `getActiveOrganization()` when unauthenticated.
 */
export const getRequestOrgContext = cache(async () => {
  const session = await getRequestSession();

  if (!session.user) {
    return {
      ...session,
      activeContext: null,
    };
  }

  const activeContext = await getActiveOrganization(
    session.supabase,
    session.user.id,
    session.user.email,
    session.userName
  );

  return {
    ...session,
    activeContext,
  };
});
