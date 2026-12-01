import { expect, it } from "vitest";
import { POST as deleteAccount } from "@/app/api/account/delete/route";
import { GET as exportAccount } from "@/app/api/account/export/route";
import { POST as transferOwnership } from "@/app/api/organizations/[id]/transfer-ownership/route";
import { ACTIVE_ORG_COOKIE_NAME, INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";
import { cookieStore, mockHttp, SESSION_ACCESS_TOKEN, setSession } from "./support";

const origin = "https://saleschat.test";
const timestamp = "2025-05-05T12:00:00.000Z";
const organization = { id: "org-renewals", name: "Renewals", slug: "renewals", plan_tier: "team", created_at: timestamp };
const teammateId = "renee-user";
const chatId = "practice-chat";
const accountDeleteRequest = () => new Request(`${origin}/api/account/delete`, {
  method: "POST", body: JSON.stringify({ confirmation: "DELETE" }),
});

it("exports the caller's data and permits deletion after ownership of their shared workspace is transferred", async () => {
  const user = setSession({
    id: "11111111-1111-4111-8111-111111111111", email: "owner_test@example.com", email_confirmed_at: timestamp,
    created_at: timestamp, user_metadata: { full_name: "Alex Morgan" },
  });
  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, organization.id);
  cookieStore.set(INVITATION_INTENT_COOKIE_NAME, "pending-elsewhere");

  let ownerId = user.id;
  let suspended = false;
  let deleted = false;
  mockHttp(async (request) => {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const authorization = request.headers.get("authorization");
    const asUser = `Bearer ${SESSION_ACCESS_TOKEN}`;
    const asAdmin = "Bearer integration-service-key";

    switch (route) {
      case "GET /auth/v1/user":
        expect(authorization).toBe(asUser);
        expect(suspended).toBe(false);
        return Response.json(user);
      case "GET /rest/v1/organization_members":
        expect(authorization).toBe(asUser);
        expect(url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
        if (url.searchParams.has("organization_id")) {
          expect(url.searchParams.get("organization_id")).toBe(`eq.${organization.id}`);
          return Response.json([{ role: ownerId === user.id ? "owner" : "admin" }]);
        }
        return Response.json([{
          organization_id: organization.id, role: "owner", organizations: organization, created_at: timestamp,
        }]);
      case "GET /rest/v1/chats":
        expect(authorization).toBe(asUser);
        expect(url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
        return Response.json([{
          id: chatId, organization_id: organization.id, product_name: "Renewal plan", created_at: timestamp,
        }]);
      case "GET /rest/v1/messages":
        expect(authorization).toBe(asUser);
        expect(url.searchParams.get("chat_id")).toBe(`in.(${chatId})`);
        expect(url.searchParams.get("order")).toBe("created_at.asc");
        return Response.json([
          { id: "msg-1", chat_id: chatId, role: "user", content: "Let's review the renewal." },
          { id: "msg-2", chat_id: chatId, role: "assistant", content: "What has changed?" },
        ]);
      case "GET /rest/v1/organization_invitations":
        if (authorization === asUser) {
          expect(url.searchParams.get("invited_by")).toBe(`eq.${user.id}`);
          expect(url.searchParams.get("organization_id")).toBe(`in.(${organization.id})`);
          return Response.json([{ id: "invite-sent", email: "prospect@example.com" }]);
        }
        expect(authorization).toBe(asAdmin);
        expect(url.searchParams.get("email")).toBe("ilike.owner\\_test@example.com");
        return Response.json([{ id: "invite-received", email: user.email }]);
      case `PUT /auth/v1/admin/users/${user.id}`: {
        expect(authorization).toBe(asAdmin);
        const { ban_duration } = await request.json();
        expect(ban_duration).toMatch(/^(876000h|none)$/);
        suspended = ban_duration !== "none";
        return Response.json(user);
      }
      case "POST /rest/v1/rpc/prepare_account_deletion":
        expect(authorization).toBe(asAdmin);
        expect(suspended).toBe(true);
        expect(await request.json()).toEqual({ target_user_id: user.id, target_email: user.email });
        if (ownerId === user.id) {
          return Response.json(
            { code: "P0001", message: `SOLE_OWNER_CONFLICT:${organization.name}` }, { status: 400 },
          );
        }
        return Response.json({
          all_org_ids: [organization.id], sole_org_ids: [],
          user_chats: [{ id: chatId, organization_id: organization.id }],
        });
      case "POST /rest/v1/rpc/transfer_organization_ownership":
        expect(authorization).toBe(asUser);
        expect(await request.json()).toEqual({ target_org_id: organization.id, new_owner_user_id: teammateId });
        ownerId = teammateId;
        return Response.json({ status: "transferred" });
      case `DELETE /auth/v1/admin/users/${user.id}`:
        expect(authorization).toBe(asAdmin);
        expect(suspended).toBe(true);
        expect(ownerId).toBe(teammateId);
        deleted = true;
        return Response.json(user);
      case "POST /auth/v1/logout":
        expect(authorization).toBe(asUser);
        expect(deleted).toBe(true);
        return new Response(null, { status: 204 });
      default:
        return undefined;
    }
  });

  const exported = await exportAccount();
  expect(exported.status).toBe(200);
  expect(exported.headers.get("content-disposition")).toContain(`attachment; filename="chat2sell-data-export-${user.id}-`);
  expect(await exported.json()).toMatchObject({
    user: { id: user.id, fullName: "Alex Morgan" },
    organizations: [{ id: organization.id, name: organization.name, role: "owner" }],
    simulations: [{
      id: chatId, organizationId: organization.id, productName: "Renewal plan",
      messages: [{ id: "msg-1", role: "user" }, { id: "msg-2", role: "assistant" }],
    }],
    invitations: { sent: [{ id: "invite-sent" }], received: [{ id: "invite-received" }] },
  });

  const blocked = await deleteAccount(accountDeleteRequest());
  expect(blocked.status).toBe(400);
  expect(await blocked.json()).toMatchObject({ error: expect.stringContaining("Please transfer ownership") });
  expect(suspended).toBe(false);
  expect(deleted).toBe(false);
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe(organization.id);

  const transferred = await transferOwnership(new Request(`${origin}/api/organizations/${organization.id}/transfer-ownership`, {
    method: "POST", body: JSON.stringify({ newOwnerUserId: teammateId }),
  }), { params: Promise.resolve({ id: organization.id }) });
  expect(transferred.status).toBe(200);

  const removed = await deleteAccount(accountDeleteRequest());
  expect(removed.status).toBe(200);
  expect(await removed.json()).toMatchObject({ success: true });
  expect(deleted).toBe(true);
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)).toBeUndefined();
  expect(cookieStore.get(INVITATION_INTENT_COOKIE_NAME)).toBeUndefined();
  const afterLogout = await exportAccount();
  expect(afterLogout.status).toBe(401);
});
