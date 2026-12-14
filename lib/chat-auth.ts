import { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { internalError, notFound } from "@/lib/api-response";
import { OrgRole } from "@/lib/tenant";
import { requireOrgFeature } from "@/lib/entitlements";
import { DbChat } from "@/types/database";

export type ChatAccessResult<T> =
  | { ok: true; chat: T; role: OrgRole }
  | { ok: false; response: NextResponse };

export interface ValidateChatOptions {
  expectedOrgId?: string;
  authorOnly?: boolean;
  selectFields?: string;
  context?: string;
  verifiedMembership?: { orgId: string; role: OrgRole };
}

/**
 * Validates that a chat exists, belongs to the user's organization,
 * and that cross-author oversight is permitted by both role and plan.
 */
export async function validateChatAccess<T = DbChat>(
  supabase: SupabaseClient<any>,
  chatId: string,
  userId: string,
  optionsOrSelectFields?: string | ValidateChatOptions,
  legacyContext = "validateChatAccess"
): Promise<ChatAccessResult<T>> {
  let selectFields = "id, product_name, product_description, organization_id, user_id";
  let expectedOrgId: string | undefined;
  let authorOnly = false;
  let context = legacyContext;
  let verifiedMembership: { orgId: string; role: OrgRole } | undefined;

  if (typeof optionsOrSelectFields === "string") {
    // If specific fields were requested, make sure organization_id and user_id are included for access control
    if (optionsOrSelectFields !== "*") {
      const fieldList = optionsOrSelectFields.split(",").map((s) => s.trim());
      if (!fieldList.includes("organization_id")) fieldList.push("organization_id");
      if (!fieldList.includes("user_id")) fieldList.push("user_id");
      selectFields = fieldList.join(", ");
    } else {
      selectFields = "*";
    }
  } else if (optionsOrSelectFields && typeof optionsOrSelectFields === "object") {
    if (optionsOrSelectFields.selectFields) {
      if (optionsOrSelectFields.selectFields !== "*") {
        const fieldList = optionsOrSelectFields.selectFields.split(",").map((s) => s.trim());
        if (!fieldList.includes("organization_id")) fieldList.push("organization_id");
        if (!fieldList.includes("user_id")) fieldList.push("user_id");
        selectFields = fieldList.join(", ");
      } else {
        selectFields = "*";
      }
    }
    expectedOrgId = optionsOrSelectFields.expectedOrgId;
    authorOnly = optionsOrSelectFields.authorOnly ?? false;
    verifiedMembership = optionsOrSelectFields.verifiedMembership;
    if (optionsOrSelectFields.context) {
      context = optionsOrSelectFields.context;
    }
  }

  // 1. Fetch chat record
  const { data: chatData, error: chatError } = await supabase
    .from("chats")
    .select(selectFields)
    .eq("id", chatId)
    .maybeSingle();

  if (chatError) {
    return {
      ok: false,
      response: internalError("Failed to verify chat ownership", chatError, context),
    };
  }

  if (!chatData) {
    return {
      ok: false,
      response: notFound("Chat not found"),
    };
  }

  const chat = chatData as unknown as {
    organization_id?: string;
    user_id?: string;
    [key: string]: unknown;
  };

  // 2. Validate tenant boundary if expectedOrgId was specified
  if (expectedOrgId && chat.organization_id !== expectedOrgId) {
    return {
      ok: false,
      response: notFound("Chat not found"),
    };
  }

  // 3. Check caller's role in the chat's organization
  if (chat.organization_id) {
    let role: OrgRole;
    if (verifiedMembership && chat.organization_id === verifiedMembership.orgId) {
      role = verifiedMembership.role;
    } else {
      const { data: membership, error: memberError } = await supabase
        .from("organization_members")
        .select("role")
        .eq("organization_id", chat.organization_id)
        .eq("user_id", userId)
        .maybeSingle();

      if (memberError || !membership) {
        return {
          ok: false,
          response: notFound("Chat not found"),
        };
      }

      role = membership.role as OrgRole;
    }

    // Personal access is available on every tier. Cross-author access is oversight.
    if (chat.user_id !== userId) {
      if (authorOnly || (role !== "owner" && role !== "admin")) {
        return { ok: false, response: notFound("Chat not found") };
      }
      const featureGate = await requireOrgFeature(supabase, chat.organization_id, "team_dashboard");
      if (!featureGate.ok) {
        return {
          ok: false,
          response: featureGate.response.status === 403
            ? notFound("Chat not found")
            : featureGate.response,
        };
      }
    }

    return { ok: true, chat: chat as unknown as T, role };
  }

  // Fallback for legacy chats without organization_id: must match user_id
  if (chat.user_id !== userId) {
    return {
      ok: false,
      response: notFound("Chat not found"),
    };
  }

  return { ok: true, chat: chat as unknown as T, role: "owner" };
}
