import { createAdminSupabaseClient } from "@/utils/supabase/admin";

export async function queueOrganizationInvitationEmail(
  email: string,
  inviteUrl: string,
): Promise<"queued" | "failed"> {
  try {
    const supabase = createAdminSupabaseClient();
    if (!supabase) return "failed";

    const { error } = await supabase.auth.admin.inviteUserByEmail(email, {
      redirectTo: inviteUrl,
    });
    if (!error) return "queued";
    if (error.code !== "email_exists" && error.code !== "user_already_exists") {
      console.warn("[Organization invitation] Auth mail request failed", error.code);
      return "failed";
    }

    // An existing account needs an invitation to the workspace, not a new Auth account.
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.ORG_INVITATION_FROM_EMAIL?.trim();
    if (!apiKey || !from) return "failed";

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "Chat2Sell",
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "You have been invited to a Chat2Sell workspace",
        text: `Open this link and sign in with this email address to review your invitation: ${inviteUrl}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return "queued";
    console.warn("[Organization invitation] Transactional mail request failed", response.status);
  } catch {
    console.warn("[Organization invitation] Mail request could not be completed");
  }
  return "failed";
}
