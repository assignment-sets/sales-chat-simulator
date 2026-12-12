import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import { DbChatUpdate, Json } from "@/types/database";
import {
  groq,
  DEFAULT_GROQ_MODEL,
  getProspectCompletionParams,
  isGroqAbortError,
} from "@/lib/groq";
import {
  extractBubbles,
  formatGroqMessages,
  MessageItem,
  StructuredProspectResponse,
} from "@/lib/prompt";
import {
  evaluateSimulationTurn,
  formatDialogueForJev,
  JEV_MAX_MESSAGES,
} from "@/lib/jev";
import {
  apiError,
  apiSuccess,
  badRequest,
  clientClosed,
  forbidden,
  internalError,
  notFound,
  rateLimited,
  unauthorized,
} from "@/lib/api-response";
import { validateChatAccess } from "@/lib/chat-auth";
import { isSimulationConcluded } from "@/lib/chat-lifecycle";
import {
  acquireChatLock,
  enforceRateLimits,
  releaseChatLock,
} from "@/lib/rate-limit";
import { getActiveOrganization } from "@/lib/tenant";
import { requireOrganizationWriteAccess } from "@/lib/organization-write-access";
import { checkAiTokenCeiling, estimateAiTokenUsage, recordAiUsage } from "@/lib/ai-usage";
import type { AiTokenUsage } from "@/lib/ai-usage";
import { invalidate } from "@/lib/cache";
import {
  dashboardKey,
  memberChatsKey,
  transcriptKey,
} from "@/lib/cache/keys";
import { MAX_USER_TURNS } from "@/lib/plans";

// Hard cap for the whole request: primary generation, one recovery call, the
// Jev evaluation and the database writes all have to fit inside this.
export const maxDuration = 60;

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

type PersistedReplyRow = {
  id: string;
  role: string;
  content: string;
  created_at: string;
};

type AdminRpcError = {
  code?: string;
  message?: string;
};

interface ReplyAdminRpcClient {
  rpc(
    fn: "persist_ai_reply_messages",
    args: {
      p_chat_id: string;
      p_expected_org_id: string;
      p_expected_user_id: string;
      p_messages: Array<Record<string, unknown>>;
    }
  ): Promise<{ data: PersistedReplyRow[] | null; error: AdminRpcError | null }>;
  rpc(
    fn: "persist_ai_chat_evaluation",
    args: {
      p_chat_id: string;
      p_expected_org_id: string;
      p_expected_user_id: string;
      p_score: number | null;
      p_evaluation_outcome: string | null;
      p_evaluation_summary: Json | null;
      p_status: string | null;
    }
  ): Promise<{ data: boolean | null; error: AdminRpcError | null }>;
}

function mapPersistReplyError(error: AdminRpcError) {
  const message = error.message ?? "";
  if (message.includes("WorkspaceWriteDenied")) {
    return forbidden("Your seat is read-only in this workspace.");
  }
  if (message.includes("MembershipRevoked")) {
    return forbidden("You no longer have permission to reply in this organization.");
  }
  if (message.includes("ChatNotFound")) {
    return notFound("Chat not found");
  }
  if (message.includes("SimulationConcluded")) {
    return apiError(
      "This simulation has already concluded and can no longer generate replies.",
      409
    );
  }
  if (message.includes("SimulationArchived")) {
    return apiError(
      "Cannot generate AI replies for an archived chat. Resume the chat to continue.",
      409
    );
  }
  return internalError(
    "Failed to persist prospect reply",
    error,
    "POST /api/chats/[id]/reply:persist"
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;

  // The client is already gone: do not start any billable work.
  if (request.signal.aborted) {
    return clientClosed();
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) {
    return internalError("Failed to resolve active organization");
  }

  // 1. Dual-check: verify chat exists and belongs to the authenticated user's active org
  const chatCheck = await validateChatAccess<{
    id: string;
    product_name: string;
    product_description: string;
    status: string;
    evaluation_outcome?: string | null;
    organization_id?: string;
  }>(
    supabase,
    id,
    user.id,
    {
      expectedOrgId: activeContext.organization.id,
      authorOnly: true,
      selectFields: "id, product_name, product_description, status, evaluation_outcome",
      context: "POST /api/chats/[id]/reply:validateChat",
    }
  );
  if (!chatCheck.ok) {
    return chatCheck.response;
  }
  const chat = chatCheck.chat;

  if (isSimulationConcluded(chat)) {
    return badRequest("This simulation has already concluded and can no longer generate replies.");
  }

  if (chat.status === "ARCHIVED") {
    return badRequest("Cannot generate AI replies for an archived chat. Resume the chat to continue.");
  }

  const writeDenied = await requireOrganizationWriteAccess(supabase, activeContext.organization.id);
  if (writeDenied) return writeDenied;

  // 2. Throttle expensive generation per user first, then per organization
  //    (keep user limits before `ai.reply.org` so sequential short-circuiting
  //    prevents a rate-limited user from exhausting the shared org bucket).
  const orgIdentifier = chat.organization_id
    ? `o:${chat.organization_id}`
    : `u:${user.id}`;
  const rateLimit = await enforceRateLimits(
    ["ai.reply.user", `u:${user.id}`],
    ["ai.reply.user.hourly", `u:${user.id}`],
    ["ai.reply.org", orgIdentifier]
  );
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  // 3. Fetch full chronological history with dual scoping
  let historyQuery = supabase
    .from("messages")
    .select("id, role, content, created_at")
    .eq("chat_id", id);

  if (chatCheck.role === "member") {
    historyQuery = historyQuery.eq("user_id", user.id);
  }

  const { data: historyRows, error: historyError } = await historyQuery
    .order("created_at", { ascending: true });

  if (historyError) {
    return internalError(
      "Failed to fetch conversation history",
      historyError,
      "POST /api/chats/[id]/reply:history"
    );
  }

  const history: MessageItem[] = (historyRows || []).map((row) => ({
    id: row.id,
    role: row.role as MessageItem["role"],
    content: row.content,
    created_at: row.created_at,
  }));

  // 4. Idempotency guard: only generate a reply if the latest message was from the user
  if (history.length === 0) {
    return apiSuccess({ messages: [] });
  }

  const lastMessage = history[history.length - 1];
  if (lastMessage.role !== "user") {
    // Prospect already replied to the latest turn
    return apiSuccess({ messages: [] });
  }

  // 5. Enforce the per-simulation turn cap
  const userTurnCount = history.filter((message) => message.role === "user").length;
  if (userTurnCount > MAX_USER_TURNS) {
    return badRequest(
      `This simulation has reached its ${MAX_USER_TURNS}-turn limit. Start a new simulation to keep practicing.`
    );
  }

  // 6. Format prompt messages with windowed & coalesced turns for Groq
  const groqMessages = formatGroqMessages(
    chat.product_name,
    chat.product_description,
    history
  );
  const promptEstimateInput = groqMessages.map((m) => m.content).join("\n");
  let groqUsageRecorded = false;

  // Helper to persist bubbles with staggered timestamps and token tracking
  const persistAndReturnBubbles = async (
    rawBubbles: unknown[],
    sentiment?: string,
    objectionType?: string,
    usage?: AiTokenUsage
  ) => {
    let cleanBubbles = rawBubbles
      .flatMap(extractBubbles)
      .map((b) => b.trim())
      .filter((b) => b.length > 0);

    if (cleanBubbles.length === 0) {
      cleanBubbles = ["Thanks for the info! Tell me a bit more."];
    }

    if (cleanBubbles.length > 3) {
      cleanBubbles = cleanBubbles.slice(0, 3);
    }

    const effectiveUsage =
      usage ??
      estimateAiTokenUsage(promptEstimateInput, cleanBubbles.join("\n"));

    const promptTokens = effectiveUsage.prompt_tokens || 0;
    const completionTokens = effectiveUsage.completion_tokens || 0;
    const totalTokens =
      effectiveUsage.total_tokens || promptTokens + completionTokens;

    // Meter the call before persisting: if the insert below fails, the tokens
    // were still billed. `recordAiUsage` never throws.
    groqUsageRecorded = true;
    await recordAiUsage(chat.organization_id, effectiveUsage);

    const baseTime = Date.now();
    const rowsToInsert = cleanBubbles.map((bubble, index) => ({
      chat_id: id,
      user_id: user.id,
      role: "assistant" as const,
      content: bubble,
      created_at: new Date(baseTime + index * 1000).toISOString(),
      prompt_tokens: index === 0 ? promptTokens : 0,
      completion_tokens: index === 0 ? completionTokens : 0,
      total_tokens: index === 0 ? totalTokens : 0,
    }));

    const adminSupabase = createAdminSupabaseClient();
    if (!adminSupabase) {
      return internalError(
        "Database administration client unconfigured",
        undefined,
        "POST /api/chats/[id]/reply:admin"
      );
    }

    const organizationId = chat.organization_id;
    if (!organizationId) {
      return internalError(
        "Missing organization context for chat",
        undefined,
        "POST /api/chats/[id]/reply:org"
      );
    }

    const adminRpc = adminSupabase as unknown as ReplyAdminRpcClient;
    const { data: insertedRows, error: insertError } = await adminRpc.rpc(
      "persist_ai_reply_messages",
      {
        p_chat_id: id,
        p_expected_org_id: organizationId,
        p_expected_user_id: user.id,
        p_messages: rowsToInsert,
      }
    );

    if (insertError) {
      return mapPersistReplyError(insertError);
    }

    const savedMessages: MessageItem[] = (insertedRows || []).map((row) => ({
      id: row.id,
      role: row.role as MessageItem["role"],
      content: row.content,
      created_at: row.created_at,
    }));

    // 7. Evaluate conversational status and performance via TypeSafe AI Jev.
    //    Skipped when the client already disconnected: the response cannot be
    //    delivered and the evaluation is extra paid work.
    let evaluationResult = null;
    if (request.signal.aborted) {
      console.warn(
        `[Chat Reply] Client disconnected before evaluation; skipping Jev for chat=${id}.`
      );
    } else {
      try {
        const evalHistory = [...history, ...savedMessages];
        evaluationResult = await evaluateSimulationTurn({
          productName: chat.product_name,
          productDescription: chat.product_description,
          history: evalHistory,
          prospectSignals: {
            buyerSentiment: sentiment,
            objectionType,
          },
        });

        // Meter estimated Jev evaluation token usage alongside Groq usage.
        const jevDialogue = formatDialogueForJev(evalHistory, JEV_MAX_MESSAGES);
        const jevEstimateInput = `${chat.product_name}\n${chat.product_description}\n${jevDialogue}`;
        const jevEstimateOutput = JSON.stringify(evaluationResult);
        await recordAiUsage(
          organizationId,
          estimateAiTokenUsage(jevEstimateInput, jevEstimateOutput)
        );

        // Update chat record with evaluation outcome and score
        const updatePayload: DbChatUpdate = {
          score: Math.round(evaluationResult.score),
          evaluation_outcome: evaluationResult.outcome,
          evaluation_summary: evaluationResult as unknown as Json,
        };

        if (evaluationResult.outcome === "deal_won") {
          updatePayload.status = "WON";
        } else if (evaluationResult.outcome === "deal_lost") {
          updatePayload.status = "LOST";
        }

        console.log(
          `[Chat Reply] Simulation ${id} evaluation: ${evaluationResult.outcome} | score=${evaluationResult.score}/5 | leadLostProb=${evaluationResult.leadLostProbability.toFixed(2)}`
        );

        const { data: evalUpdated, error: updateChatErr } = await adminRpc.rpc(
          "persist_ai_chat_evaluation",
          {
            p_chat_id: id,
            p_expected_org_id: organizationId,
            p_expected_user_id: user.id,
            p_score: updatePayload.score ?? null,
            p_evaluation_outcome: updatePayload.evaluation_outcome ?? null,
            p_evaluation_summary: updatePayload.evaluation_summary ?? null,
            p_status: updatePayload.status ?? null,
          }
        );

        if (updateChatErr || evalUpdated === false) {
          console.warn(
            "[Chat Reply] Could not update chat status with evaluation:",
            updateChatErr ?? "persist_ai_chat_evaluation returned false"
          );
        }
      } catch (evalErr) {
        console.warn("[Jev] Background turn evaluation error:", evalErr);
      }
    }

    // Bubbles are persisted and the chat row may have been re-evaluated, so the
    // org aggregates, this transcript and the author's member list are stale.
    await invalidate(
      dashboardKey(organizationId),
      transcriptKey(organizationId, id),
      memberChatsKey(organizationId, user.id)
    );

    return apiSuccess({
      messages: savedMessages,
      sentiment,
      objection_type: objectionType,
      tokens_used: totalTokens,
      evaluation: evaluationResult,
    });
  };

  // 8. Enforce the organization's monthly AI usage safety ceiling. This runs
  //    after the free guards above so an idempotent no-op never returns 403.
  const ceiling = await checkAiTokenCeiling(supabase, chat.organization_id);
  if (!ceiling.ok) {
    return ceiling.response;
  }

  // 9. Prevent concurrent generations for the same conversation. The lock TTL
  //     matches `maxDuration` so it can never expire while this invocation is
  //     still allowed to run.
  const lockKey = `reply:${id}`;
  const lockAcquired = await acquireChatLock(lockKey, 60);
  if (!lockAcquired) {
    return rateLimited(3000);
  }

  try {
    // 10. Invoke Groq with Structured Outputs (json_schema on Qwen 3.8, json_object fallback)
    //     for multi-bubble replies. `signal` stops generation the moment the client disconnects;
    //     the per-request timeout bounds the wait for the first response byte.
    const completion = await groq.chat.completions.create(
      {
        model: DEFAULT_GROQ_MODEL,
        messages: groqMessages,
        ...getProspectCompletionParams(DEFAULT_GROQ_MODEL),
        max_completion_tokens: 1024,
      },
      {
        signal: request.signal,
        timeout: 20_000,
        maxRetries: 1,
      }
    );

    const rawContent = completion.choices[0]?.message?.content || "{}";
    let parsed: StructuredProspectResponse = { messages: [] };

    try {
      parsed = JSON.parse(rawContent);
    } catch {
      // Handled by extractBubbles below
    }

    const bubbles = extractBubbles(parsed.messages?.length ? parsed : rawContent);

    return await persistAndReturnBubbles(
      bubbles,
      parsed.buyer_sentiment,
      parsed.objection_type,
      completion.usage
    );
  } catch (err: unknown) {
    // A disconnected client is not a generation failure. Retrying here would
    // bill a second completion for a response nobody will read, so meter the
    // prompt tokens already sent to Groq and exit deterministically.
    if (request.signal.aborted || isGroqAbortError(err)) {
      console.warn(
        `[Chat Reply] Generation aborted for chat=${id}; skipping recovery call.`
      );
      if (!groqUsageRecorded) {
        groqUsageRecorded = true;
        await recordAiUsage(
          chat.organization_id,
          estimateAiTokenUsage(promptEstimateInput, "")
        );
      }
      return clientClosed();
    }

    console.warn("Groq JSON mode error, attempting recovery:", err);

    // 1. Check if Groq returned failed_generation or usage in error payload
    const anyErr = err as Record<string, any>;
    const failedGen =
      anyErr?.error?.error?.failed_generation ||
      anyErr?.error?.failed_generation ||
      anyErr?.failed_generation;
    const errorUsage = (anyErr?.error?.usage || anyErr?.usage) as
      | AiTokenUsage
      | undefined;
    const primaryErrorUsage: AiTokenUsage | undefined =
      errorUsage ??
      (typeof failedGen === "string"
        ? estimateAiTokenUsage(promptEstimateInput, failedGen)
        : undefined);

    if (typeof failedGen === "string" && failedGen.trim().length > 0) {
      const recoveredBubbles = extractBubbles(failedGen);
      if (recoveredBubbles.length > 0) {
        return await persistAndReturnBubbles(
          recoveredBubbles,
          undefined,
          undefined,
          primaryErrorUsage
        );
      }
    }

    // Meter the failed primary attempt before running the fallback completion
    // so rejected/unusable JSON-mode generations still count toward the ceiling.
    if (primaryErrorUsage) {
      groqUsageRecorded = true;
      await recordAiUsage(chat.organization_id, primaryErrorUsage);
    }

    // Track fallback Groq call independently from the primary attempt.
    groqUsageRecorded = false;

    // 2. Fallback: call Groq without response_format to salvage conversational turn
    try {
      const fallbackCompletion = await groq.chat.completions.create(
        {
          model: DEFAULT_GROQ_MODEL,
          messages: groqMessages,
          temperature: 0.7,
          max_completion_tokens: 300,
        },
        {
          signal: request.signal,
          timeout: 10_000,
          maxRetries: 0,
        }
      );

      const fallbackText =
        fallbackCompletion.choices[0]?.message?.content || "";
      const fallbackBubbles = extractBubbles(fallbackText);

      return await persistAndReturnBubbles(
        fallbackBubbles,
        undefined,
        undefined,
        fallbackCompletion.usage
      );
    } catch (fallbackErr) {
      if (!groqUsageRecorded) {
        groqUsageRecorded = true;
        await recordAiUsage(
          chat.organization_id,
          estimateAiTokenUsage(promptEstimateInput, "")
        );
      }

      if (request.signal.aborted || isGroqAbortError(fallbackErr)) {
        console.warn(
          `[Chat Reply] Recovery generation aborted for chat=${id}; client is gone.`
        );
        return clientClosed();
      }

      return internalError(
        "Failed to generate prospect reply",
        fallbackErr,
        "POST /api/chats/[id]/reply:groq"
      );
    }
  } finally {
    await releaseChatLock(lockKey);
  }
}
