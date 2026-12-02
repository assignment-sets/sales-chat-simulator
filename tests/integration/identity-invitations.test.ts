import type { User } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { GET as confirmationPage, POST as confirmEmail } from "@/app/auth/callback/route";
import { GET as previewInvitation, POST as acceptInvitation } from "@/app/api/invitations/[token]/route";
import { POST as resendInvitation } from "@/app/api/organizations/[id]/invitations/[inviteId]/resend/route";
import { GET as listMembers, POST as inviteMember } from "@/app/api/organizations/[id]/members/route";
import { GET as listOrganizations } from "@/app/api/organizations/route";
import { ACTIVE_ORG_COOKIE_NAME, INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";
import { cookieStore, mockHttp, SESSION_ACCESS_TOKEN, setSession } from "./support";

const origin = "https://saleschat.test";
const org = { id: "org-revenue", name: "Revenue Team", slug: "revenue", plan_tier: "team" };
const inviteId = "invite-1";
const oldToken = "invitation-original";
const token = "invitation-refreshed";
const now = "2025-05-05T12:00:00.000Z";
const owner: User = {
  id: "user-owner", email: "owner@example.com", aud: "authenticated",
  app_metadata: {}, user_metadata: {}, created_at: now,
};
const teammate: User = { ...owner, id: "user-teammate", email: "teammate@example.com" };

const membersUrl = `${origin}/api/organizations/${org.id}/members`;
const orgContext = { params: Promise.resolve({ id: org.id }) };
const inviteContext = { params: Promise.resolve({ token }) };

it("refreshes a workspace invitation and uses the verified email session to join that workspace", async () => {
  setSession(owner);
  const accessToken = "verified-teammate-access-token";
  let pendingToken: string | null = null;
  let joined = false;
  const deliveries: string[] = [];
  let verifications = 0;

  mockHttp(async (request) => {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const authToken = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const requester = authToken === accessToken ? teammate : owner;

    switch (route) {
      case "GET /auth/v1/user":
        expect([SESSION_ACCESS_TOKEN, accessToken]).toContain(authToken);
        return Response.json(requester);
      case "POST /auth/v1/verify":
        verifications++;
        expect(await request.json()).toMatchObject({ token_hash: "email-verification-hash", type: "signup" });
        return Response.json({
          access_token: accessToken, refresh_token: "verified-teammate-refresh-token",
          expires_in: 3600, token_type: "bearer", user: teammate,
        });
      case "POST /auth/v1/invite":
        expect(authToken).toBe("integration-service-key");
        expect(await request.json()).toMatchObject({ email: teammate.email });
        deliveries.push(url.searchParams.get("redirect_to") ?? "");
        return Response.json(teammate);
      case "GET /rest/v1/organization_members": {
        expect(url.searchParams.get("user_id")).toBe(`eq.${requester.id}`);
        if (url.searchParams.has("organization_id")) {
          expect(url.searchParams.get("organization_id")).toBe(`eq.${org.id}`);
          if (requester.id === owner.id) return Response.json([{ role: "owner" }]);
          return Response.json(joined ? [{ role: "member" }] : []);
        }
        return Response.json(joined && requester.id === teammate.id ? [{
          id: "membership-2", organization_id: org.id, user_id: teammate.id,
          role: "member", created_at: now, organization: org,
        }] : []);
      }
      case "GET /rest/v1/organizations":
        expect(url.searchParams.get("id")).toBe(`eq.${org.id}`);
        return Response.json([{ ...org, dodo_subscription_id: null }]);
      case "HEAD /rest/v1/organization_members":
      case "HEAD /rest/v1/organization_invitations":
        expect(url.searchParams.get("organization_id")).toBe(`eq.${org.id}`);
        return new Response(null, { headers: { "content-range": route.endsWith("_members") ? "0-0/1" : "*/0" } });
      case "POST /rest/v1/rpc/invite_or_add_org_member":
        expect(await request.json()).toEqual({ target_org_id: org.id, target_email: teammate.email, target_role: "member" });
        pendingToken = oldToken;
        return Response.json({ status: "invited", token: oldToken });
      case "POST /rest/v1/rpc/resend_organization_invitation":
        expect(await request.json()).toEqual({ target_org_id: org.id, target_invite_id: inviteId });
        expect(pendingToken).toBe(oldToken);
        pendingToken = token;
        return Response.json({ id: inviteId, token, email: teammate.email });
      case "POST /rest/v1/rpc/get_invitation_by_token": {
        expect(authToken).toBe("integration-service-key");
        const { invite_token } = await request.json();
        return Response.json(pendingToken === invite_token ? {
          organization: org, email: teammate.email, role: "member", is_expired: false,
        } : null);
      }
      case "POST /rest/v1/rpc/accept_organization_invitation":
        expect(authToken).toBe(accessToken);
        expect(await request.json()).toEqual({ invite_token: pendingToken });
        joined = true;
        pendingToken = null;
        return Response.json({ status: "accepted", organization_id: org.id, role: "member" });
      case "POST /rest/v1/rpc/get_my_org_entitlements":
        return Response.json([{ organization_id: org.id, effective_plan_tier: org.plan_tier }]);
      case "POST /rest/v1/rpc/get_organization_members":
        expect(await request.json()).toEqual({ target_org_id: org.id });
        return Response.json(joined ? [{ user_id: teammate.id, role: "member" }] : []);
      default:
        return undefined;
    }
  });

  const invitation = await inviteMember(new Request(membersUrl, {
    method: "POST", body: JSON.stringify({ email: " Teammate@Example.com ", role: "member" }),
  }), orgContext);
  expect(invitation.status).toBe(201);
  expect(await invitation.json()).toMatchObject({ result: { invite_url: `${origin}/invite/${oldToken}` } });

  const resent = await resendInvitation(
    new Request(`${origin}/api/organizations/${org.id}/invitations/${inviteId}/resend`, { method: "POST" }),
    { params: Promise.resolve({ id: org.id, inviteId }) },
  );
  expect(resent.status).toBe(200);
  expect(await resent.json()).toMatchObject({ invitation: { invite_url: `${origin}/invite/${token}` } });
  expect(deliveries).toEqual([`${origin}/invite/${oldToken}`, `${origin}/invite/${token}`]);

  // The invite link opens in the recipient's browser, which has no session yet.
  cookieStore.clear();
  const obsolete = await previewInvitation(new Request(`${origin}/api/invitations/${oldToken}`), {
    params: Promise.resolve({ token: oldToken }),
  });
  expect(obsolete.status).toBe(404);
  const preview = await previewInvitation(new Request(`${origin}/api/invitations/${token}`), inviteContext);
  expect(await preview.json()).toMatchObject({ current_user: null, is_already_member: false });
  const intent = preview.cookies.get(INVITATION_INTENT_COOKIE_NAME);
  expect(intent).toMatchObject({ value: token, httpOnly: true, sameSite: "lax" });
  cookieStore.set(INVITATION_INTENT_COOKIE_NAME, token);
  const acceptanceRequest = () => new Request(`${origin}/api/invitations/${token}`, { method: "POST" });
  expect((await acceptInvitation(acceptanceRequest(), inviteContext)).status).toBe(401);

  const interstitial = await confirmationPage(new NextRequest(
    `${origin}/auth/callback?token_hash=email-verification-hash&type=signup&next=/chats`,
  ));
  expect(interstitial.status).toBe(200);
  expect(await interstitial.text()).toContain(`name="next" value="/invite/${token}"`);
  expect(verifications).toBe(0);

  const confirmationBody = () => new URLSearchParams({
    token_hash: "email-verification-hash", type: "signup", next: `/invite/${token}`,
  });
  const crossSite = await confirmEmail(new NextRequest(`${origin}/auth/confirm`, {
    method: "POST", headers: { "sec-fetch-site": "cross-site" }, body: confirmationBody(),
  }));
  expect(crossSite.status).toBe(403);
  expect(verifications).toBe(0);

  const confirmed = await confirmEmail(new NextRequest(`${origin}/auth/confirm`, {
    method: "POST", headers: { origin }, body: confirmationBody(),
  }));
  expect(confirmed.status).toBe(303);
  expect(confirmed.headers.get("location")).toBe(`${origin}/invite/${token}`);
  expect(cookieStore.get(INVITATION_INTENT_COOKIE_NAME)).toBeUndefined();
  expect(verifications).toBe(1);

  const accepted = await acceptInvitation(acceptanceRequest(), inviteContext);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toEqual({ success: true, organization_id: org.id, role: "member" });
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe(org.id);

  const organizations = await listOrganizations();
  expect(await organizations.json()).toMatchObject({ active_organization: org, role: "member" });
  const members = await listMembers(new Request(membersUrl), orgContext);
  expect(await members.json()).toEqual({
    current_user_id: teammate.id, current_user_role: "member", invitations: [],
    seats_used: null,
    members: [{ user_id: teammate.id, role: "member" }],
  });
});
