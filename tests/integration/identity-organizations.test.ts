import { expect, it, vi } from "vitest";
import { login } from "@/app/auth/actions";
import { GET as listOrganizations, POST as createOrganization } from "@/app/api/organizations/route";
import { DELETE as deleteOrganization, PATCH as renameOrganization } from "@/app/api/organizations/[id]/route";
import { POST as switchOrganization } from "@/app/api/organizations/switch/route";
import { POST as changeTier } from "@/app/api/organizations/tier/route";
import { ACTIVE_ORG_COOKIE_NAME } from "@/lib/tenant";
import { cookieStore, mockHttp, SESSION_ACCESS_TOKEN } from "./support";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const origin = "https://saleschat.test";
const timestamp = "2025-05-05T12:00:00.000Z";
const user = {
  id: "alex-user", email: "alex@example.com", aud: "authenticated",
  app_metadata: {}, user_metadata: {}, created_at: timestamp,
};
const primaryId = "alex-personal";
const newId = "alex-revenue";
const primaryOrg = {
  id: primaryId, name: "Alex's Workspace", slug: "alex-personal",
  plan_tier: "starter", created_at: timestamp, updated_at: timestamp,
};

function jsonRequest(path: string, method: string, body: object) {
  return new Request(`${origin}/api/organizations${path}`, {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

it("logs in, provisions a personal workspace, and preserves workspace selection across changes", async () => {
  const workspaces = new Map<string, typeof primaryOrg>();

  mockHttp(async (request) => {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    if (route === "POST /auth/v1/token") {
      expect(url.searchParams.get("grant_type")).toBe("password");
      expect(await request.json()).toMatchObject({ email: user.email, password: "IntegrationPassword1!" });
      return Response.json({
        access_token: SESSION_ACCESS_TOKEN, refresh_token: "alex-refresh-token",
        expires_in: 3600, token_type: "bearer", user,
      });
    }
    expect(request.headers.get("authorization")).toBe(`Bearer ${SESSION_ACCESS_TOKEN}`);
    switch (route) {
      case "GET /auth/v1/user":
        return Response.json(user);
      case "HEAD /rest/v1/organization_members":
        expect(url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
        expect(url.searchParams.get("role")).toBe("eq.owner");
        return new Response(null, { headers: { "content-range": "0-0/1" } });
      case "GET /rest/v1/organization_members": {
        expect(url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
        const organizationFilter = url.searchParams.get("organization_id");
        if (organizationFilter) {
          return Response.json(workspaces.has(organizationFilter.slice(3)) ? [{ role: "owner" }] : []);
        }
        return Response.json(Array.from(workspaces.values(), (organization) => ({
          id: `membership-${organization.id}`, organization_id: organization.id, user_id: user.id,
          role: "owner", organization, created_at: timestamp,
        })));
      }
      case "POST /rest/v1/rpc/ensure_default_organization": {
        expect(await request.json()).toEqual({ org_name: primaryOrg.name });
        const created = workspaces.size === 0;
        if (created) workspaces.set(primaryId, primaryOrg);
        return Response.json(created);
      }
      case "POST /rest/v1/rpc/create_organization_with_owner": {
        const { org_name, org_slug } = await request.json();
        expect(org_name).toBe("Revenue Practice");
        expect(org_slug).toMatch(/^revenue-practice-/);
        const organization = { ...primaryOrg, id: newId, name: org_name, slug: org_slug };
        workspaces.set(organization.id, organization);
        return Response.json({ ...organization, role: "owner", member_id: `membership-${organization.id}` });
      }
      case "GET /rest/v1/organizations":
        expect(url.searchParams.get("id")).toBe(`eq.${newId}`);
        return Response.json([workspaces.get(newId)]);
      case "PATCH /rest/v1/organizations": {
        expect(url.searchParams.get("id")).toBe(`eq.${newId}`);
        const { name } = await request.json();
        const organization = { ...workspaces.get(newId)!, name };
        workspaces.set(newId, organization);
        return Response.json([organization]);
      }
      case "DELETE /rest/v1/organizations":
        expect(url.searchParams.get("id")).toBe(`eq.${newId}`);
        return Response.json(workspaces.delete(newId) ? [{ id: newId }] : []);
      default:
        return undefined;
    }
  });

  const form = new FormData();
  form.set("email", user.email);
  form.set("password", "IntegrationPassword1!");
  await expect(login(form)).rejects.toMatchObject({ digest: expect.stringContaining(";/chats;") });

  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "inaccessible-workspace");
  const personal = await listOrganizations();
  expect(personal.status).toBe(200);
  expect(await personal.json()).toMatchObject({ active_organization: { id: primaryId, name: primaryOrg.name }, role: "owner" });
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe(primaryId);

  const created = await createOrganization(jsonRequest("", "POST", { name: " Revenue Practice " }));
  expect(created.status).toBe(201);
  expect(await created.json()).toMatchObject({ organization: { id: newId, name: "Revenue Practice" } });
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe(newId);

  const context = { params: Promise.resolve({ id: newId }) };
  const renamed = await renameOrganization(jsonRequest(`/${newId}`, "PATCH", { name: "Renewals Team" }), context);
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toMatchObject({ organization: { id: newId, name: "Renewals Team" } });

  const backToPersonal = await switchOrganization(jsonRequest("/switch", "POST", { organization_id: primaryId }));
  expect(await backToPersonal.json()).toMatchObject({ active_organization_id: primaryId });
  const rejectedSwitch = await switchOrganization(jsonRequest("/switch", "POST", { organization_id: "outside-workspace" }));
  expect(rejectedSwitch.status).toBe(403);

  const selected = await listOrganizations();
  expect(await selected.json()).toMatchObject({ active_organization: { id: primaryId } });
  const backToTeam = await switchOrganization(jsonRequest("/switch", "POST", { organization_id: newId }));
  expect(backToTeam.status).toBe(200);

  const planChange = await changeTier(jsonRequest("/tier", "POST", { plan_tier: "team" }));
  expect(planChange.status).toBe(403);
  expect(await planChange.json()).toMatchObject({ error: expect.stringContaining("Self-service") });

  const removed = await deleteOrganization(jsonRequest(`/${newId}`, "DELETE", { confirmation: "Renewals Team" }), context);
  expect(await removed.json()).toMatchObject({ deleted_organization_id: newId, next_organization_id: primaryId });
  expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe(primaryId);
  const remaining = await listOrganizations();
  expect(await remaining.json()).toMatchObject({
    active_organization: { id: primaryId }, organizations: [{ organization_id: primaryId }],
  });
});
