import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import {
  apiSuccess,
  forbidden,
  internalError,
  notFound,
  unauthorized,
} from "@/lib/api-response";
import { cached } from "@/lib/cache";
import { transcriptKey } from "@/lib/cache/keys";
import { CACHE_TTLS } from "@/lib/cache/policies";
import { requireFeature } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getActiveOrganization } from "@/lib/tenant";
import { DbMessage } from "@/types/database";

interface RouteContext {
  params: Promise<{
    chatId: string;
  }>;
}

interface ChatTranscript {
  chat: { user_id: string | null; created_at: string };
  messages: (DbMessage | Record<string, unknown>)[];
}

class TranscriptLoadError extends Error {
  readonly internal?: unknown;
  readonly context?: string;

  constructor(message: string, internal?: unknown, context?: string) {
    super(message);
    this.name = "TranscriptLoadError";
    this.internal = internal;
    this.context = context;
  }
}

async function loadMessages(
  supabase: SupabaseClient,
  chatId: string
): Promise<ChatTranscript["messages"]> {
  const { data: messages, error: msgsError } = await supabase
    .from("messages")
    .select("id, role, content, created_at, prompt_tokens, completion_tokens, total_tokens")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true });

  if (msgsError) {
    throw new TranscriptLoadError(
      "Failed to fetch conversation history",
      msgsError,
      "GET /api/dashboard/chats/[chatId]:messages"
    );
  }

  return messages || [];
}

export async function GET(request: Request, context: RouteContext) {
  const { chatId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const rateLimit = await enforceRateLimit("dashboard.read", `u:${user.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) {
    return internalError("Failed to resolve active organization");
  }

  const { organization, role } = activeContext;

  if (role !== "owner" && role !== "admin") {
    return forbidden("Viewing conversation transcripts is restricted to organization owners and admins");
  }

  // Enforce Pro/Scale plan tier requirement for Team Oversight Dashboard
  const featureGate = requireFeature(organization, "team_dashboard");
  if (!featureGate.ok) {
    return featureGate.response;
  }

  // Verify the chat is still visible even when its transcript is in Redis.
  const { data: chat, error: chatError } = await supabase
    .from("chats")
    .select("id, product_name, product_description, status, score, evaluation_outcome, tokens_used, created_at, user_id, ai_feedback")
    .eq("id", chatId)
    .eq("organization_id", organization.id)
    .maybeSingle();

  if (chatError) {
    return internalError("Failed to fetch simulation", chatError, "GET /api/dashboard/chats/[chatId]:chat");
  }

  if (!chat) {
    return notFound("Simulation not found in this organization");
  }

  try {
    const transcript = await cached<ChatTranscript>(
      transcriptKey(organization.id, chatId),
      CACHE_TTLS.transcript,
      async () => ({
        chat: { user_id: chat.user_id, created_at: chat.created_at },
        messages: await loadMessages(supabase, chatId),
      })
    );
    const messages = transcript.chat.user_id === chat.user_id &&
      transcript.chat.created_at === chat.created_at
      ? transcript.messages
      : await loadMessages(supabase, chatId);
    return apiSuccess({ chat, messages });
  } catch (error) {
    if (error instanceof TranscriptLoadError) {
      return internalError(error.message, error.internal, error.context);
    }
    return internalError(
      "Failed to fetch conversation",
      error,
      "GET /api/dashboard/chats/[chatId]"
    );
  }
}
