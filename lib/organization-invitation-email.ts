import { createAdminSupabaseClient } from "@/utils/supabase/admin";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function buildOrganizationInvitationHtml(inviteUrl: string): string {
  const safeUrl = escapeHtml(inviteUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>Join your Chat2Sell workspace</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f3f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0b0c0e;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f3f1;">
    <tr>
      <td align="center" style="padding:36px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background-color:#ffffff;border:1px solid #e3e2e0;border-radius:10px;">
          <tr>
            <td style="padding:28px 28px 20px 28px;border-bottom:1px solid #e3e2e0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="padding-right:10px;">
                    <img src="https://chat2sell.in/brand/chat2sell-icon-circle.png" alt="Chat2Sell" width="32" height="32" style="display:block;width:32px;height:32px;border:0;border-radius:16px;" />
                  </td>
                  <td valign="middle" style="font-size:16px;font-weight:700;color:#0b0c0e;letter-spacing:-0.01em;">
                    Chat2Sell
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px 28px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;font-weight:600;color:#0b0c0e;letter-spacing:-0.01em;">
                Join your Chat2Sell workspace
              </h1>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#38393b;">
                Open the link below and sign in with this email address to review and accept your workspace invitation.
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#bb4c08" style="border-radius:7px;background-color:#bb4c08;">
                    <a href="${safeUrl}" target="_blank" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#fbfaf9;text-decoration:none;border-radius:7px;">
                      Review invitation
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0 0;font-size:12px;line-height:1.5;color:#636567;word-break:break-all;">
                If the button doesn&rsquo;t work, copy and paste this link into your browser:<br />
                <a href="${safeUrl}" style="color:#bb4c08;text-decoration:underline;">${safeUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px 28px;border-top:1px solid #e3e2e0;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#636567;">
                If you weren&rsquo;t expecting this invitation, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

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
    if (!apiKey || !from || !isHttpUrl(inviteUrl)) return "failed";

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
        html: buildOrganizationInvitationHtml(inviteUrl),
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
