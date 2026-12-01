import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { ChatRoom, type ChatRoomProps } from "@/components/chat/ChatRoom";
import { MessageItem } from "@/components/chat/ChatMessageList";
import { validateChatAccess } from "@/lib/chat-auth";
import { resolveEffectiveOrgPlanTier } from "@/lib/entitlements";
import { getActiveOrganization } from "@/lib/tenant";

interface ChatPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ChatDetailPage({ params }: ChatPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) notFound();

  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) notFound();

  const chatCheck = await validateChatAccess<ChatRoomProps["chat"] & {
    organization_id: string;
    user_id: string;
    organization:
      | { plan_tier?: string | null; dodo_subscription_id?: string | null }
      | { plan_tier?: string | null; dodo_subscription_id?: string | null }[]
      | null;
  }>(supabase, id, user.id, {
    expectedOrgId: activeContext.organization.id,
    authorOnly: true,
    selectFields:
      "id, product_name, product_description, status, score, evaluation_outcome, ai_feedback, organization:organizations(plan_tier, dodo_subscription_id)",
    context: "ChatDetailPage:validateChat",
  });
  if (!chatCheck.ok) {
    if (chatCheck.response.status >= 500) throw new Error("Unable to load simulation");
    notFound();
  }
  const chat = chatCheck.chat;

  const orgRel = Array.isArray(chat.organization)
    ? chat.organization[0]
    : chat.organization;
  const resolvedTier = await resolveEffectiveOrgPlanTier(supabase, {
    id: chat.organization_id,
    plan_tier: (orgRel as { plan_tier?: string | null } | null)?.plan_tier,
    dodo_subscription_id: (orgRel as { dodo_subscription_id?: string | null } | null)
      ?.dodo_subscription_id,
  });
  const planTier = resolvedTier.planTier;

  const clientChat: ChatRoomProps["chat"] = {
    id: chat.id,
    product_name: chat.product_name,
    product_description: chat.product_description,
    status: chat.status,
    score: chat.score,
    evaluation_outcome: chat.evaluation_outcome,
    ai_feedback: chat.ai_feedback,
  };

  const PAGE_SIZE = 50;
  const { data: messageRows } = await supabase
    .from("messages")
    .select("id, role, content, created_at")
    .eq("chat_id", id)
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);

  // Reverse so they are displayed in ascending chronological order
  const initialMessages: MessageItem[] = (messageRows || [])
    .slice()
    .reverse()
    .map((row) => ({
      id: row.id,
      role: row.role as MessageItem["role"],
      content: row.content,
      created_at: row.created_at,
    }));

  const initialHasMore = (messageRows || []).length === PAGE_SIZE;

  return (
    <ChatRoom
      key={clientChat.id}
      chat={clientChat}
      initialMessages={initialMessages}
      initialHasMore={initialHasMore}
      planTier={planTier}
    />
  );
}
