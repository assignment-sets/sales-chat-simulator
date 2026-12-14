import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH, DELETE } from "@/app/api/organizations/[id]/members/route";
import { setupMockAuth } from "../../utils/mock-supabase";
import * as tenantModule from "@/lib/tenant";
import * as cacheModule from "@/lib/cache";

describe("Member route memberId + userId binding", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("PATCH /api/organizations/[id]/members", () => {
    it("rejects non-string or empty userId when provided", async () => {
      setupMockAuth({ userId: "owner-1", orgId: "org-1", role: "owner" });
      vi.spyOn(tenantModule, "validateOrgMembership").mockResolvedValue({
        isMember: true,
        role: "owner",
      });

      const resEmpty = await PATCH(
        new Request("http://localhost:3000/api/organizations/org-1/members", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: "mem-1", userId: "   ", role: "admin" }),
        }),
        { params: Promise.resolve({ id: "org-1" }) }
      );
      expect(resEmpty.status).toBe(400);

      const resNonString = await PATCH(
        new Request("http://localhost:3000/api/organizations/org-1/members", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: "mem-1", userId: 123, role: "admin" }),
        }),
        { params: Promise.resolve({ id: "org-1" }) }
      );
      expect(resNonString.status).toBe(400);
    });

    it("binds userId on both lookup and update queries and rejects mismatched memberId/userId", async () => {
      const { mockClient } = setupMockAuth({
        userId: "owner-1",
        orgId: "org-1",
        role: "owner",
      });
      vi.spyOn(tenantModule, "validateOrgMembership").mockResolvedValue({
        isMember: true,
        role: "owner",
      });
      vi.spyOn(cacheModule, "invalidateOrgMembers").mockResolvedValue();

      const lookupEqCalls: Array<[string, unknown]> = [];
      const updateEqCalls: Array<[string, unknown]> = [];
      let callPhase = 0;

      mockClient.from = vi.fn(() => {
        callPhase += 1;
        const phase = callPhase;
        const builder: any = {
          select: vi.fn(() => builder),
          update: vi.fn(() => builder),
          eq: vi.fn((col: string, val: unknown) => {
            if (phase === 1) lookupEqCalls.push([col, val]);
            if (phase === 2) updateEqCalls.push([col, val]);
            return builder;
          }),
          maybeSingle: vi.fn(async () => {
            if (phase === 1) {
              return {
                data: { id: "mem-2", user_id: "user-2", role: "member" },
                error: null,
              };
            }
            return {
              data: {
                id: "mem-2",
                user_id: "user-2",
                role: "admin",
                created_at: "2026-01-01T00:00:00Z",
              },
              error: null,
            };
          }),
        };
        return builder;
      }) as any;

      const res = await PATCH(
        new Request("http://localhost:3000/api/organizations/org-1/members", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: "mem-2", userId: "user-2", role: "admin" }),
        }),
        { params: Promise.resolve({ id: "org-1" }) }
      );

      expect(res.status).toBe(200);
      expect(lookupEqCalls).toEqual(
        expect.arrayContaining([
          ["organization_id", "org-1"],
          ["id", "mem-2"],
          ["user_id", "user-2"],
        ])
      );
      expect(updateEqCalls).toEqual(
        expect.arrayContaining([
          ["id", "mem-2"],
          ["user_id", "user-2"],
          ["organization_id", "org-1"],
        ])
      );

      // Mismatched userId returns 404 before updating
      callPhase = 0;
      const mismatchRes = await PATCH(
        new Request("http://localhost:3000/api/organizations/org-1/members", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            memberId: "mem-2",
            userId: "different-user",
            role: "admin",
          }),
        }),
        { params: Promise.resolve({ id: "org-1" }) }
      );
      expect(mismatchRes.status).toBe(404);
      expect(callPhase).toBe(1);
    });
  });

  describe("DELETE /api/organizations/[id]/members", () => {
    it("binds both memberId and userId on lookup and delete queries", async () => {
      const { mockClient } = setupMockAuth({
        userId: "owner-1",
        orgId: "org-1",
        role: "owner",
      });
      vi.spyOn(tenantModule, "validateOrgMembership").mockResolvedValue({
        isMember: true,
        role: "owner",
      });
      vi.spyOn(cacheModule, "invalidateOrgMembers").mockResolvedValue();

      const lookupEqCalls: Array<[string, unknown]> = [];
      const deleteEqCalls: Array<[string, unknown]> = [];
      let callPhase = 0;

      mockClient.from = vi.fn(() => {
        callPhase += 1;
        const phase = callPhase;
        const builder: any = {
          select: vi.fn(() => builder),
          delete: vi.fn(() => builder),
          eq: vi.fn((col: string, val: unknown) => {
            if (phase === 1) lookupEqCalls.push([col, val]);
            if (phase === 2) deleteEqCalls.push([col, val]);
            return builder;
          }),
          maybeSingle: vi.fn(async () => ({
            data: { id: "mem-2", user_id: "user-2", role: "member" },
            error: null,
          })),
          then: (onfulfilled: any, onrejected: any) =>
            Promise.resolve({ data: [{ id: "mem-2" }], error: null }).then(
              onfulfilled,
              onrejected
            ),
        };
        return builder;
      }) as any;

      const res = await DELETE(
        new Request(
          "http://localhost:3000/api/organizations/org-1/members?memberId=mem-2&userId=user-2",
          { method: "DELETE" }
        ),
        { params: Promise.resolve({ id: "org-1" }) }
      );

      expect(res.status).toBe(200);
      expect(lookupEqCalls).toEqual(
        expect.arrayContaining([
          ["organization_id", "org-1"],
          ["id", "mem-2"],
          ["user_id", "user-2"],
        ])
      );
      expect(deleteEqCalls).toEqual(
        expect.arrayContaining([
          ["id", "mem-2"],
          ["user_id", "user-2"],
          ["organization_id", "org-1"],
        ])
      );

      // Mismatched userId returns 404 before deleting
      callPhase = 0;
      const mismatchRes = await DELETE(
        new Request(
          "http://localhost:3000/api/organizations/org-1/members?memberId=mem-2&userId=wrong-user",
          { method: "DELETE" }
        ),
        { params: Promise.resolve({ id: "org-1" }) }
      );
      expect(mismatchRes.status).toBe(404);
      expect(callPhase).toBe(1);
    });
  });

  describe("WorkspaceMembersSection request payloads", () => {
    it("sends userId alongside memberId in PATCH and DELETE requests", () => {
      const sectionSource = fs.readFileSync(
        path.resolve(process.cwd(), "components/settings/WorkspaceMembersSection.tsx"),
        "utf8"
      );
      expect(sectionSource).toMatch(
        /memberId=\$\{encodeURIComponent\(member\.id\)\}&userId=\$\{encodeURIComponent\(member\.user_id\)\}/
      );
      expect(sectionSource).toMatch(
        /JSON\.stringify\(\{\s*memberId:\s*member\.id,\s*userId:\s*member\.user_id,\s*role:\s*newRole\s*\}\)/
      );
    });
  });
});
