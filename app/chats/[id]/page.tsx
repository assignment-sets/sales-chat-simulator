import { notFound } from "next/navigation";
import { ChatRoom, type ChatRoomProps } from "@/components/chat/ChatRoom";
import { MessageItem } from "@/components/chat/ChatMessageList";
import { validateChatAccess } from "@/lib/chat-auth";
import { getRequestOrgContext } from "@/lib/server-context";

interface ChatPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ChatDetailPage({ params }: ChatPageProps) {
  const { id } = await params;
  const { supabase, user, activeContext } = await getRequestOrgContext();

  if (!user) notFound();
  if (!activeContext) notFound();

  const chatCheck = await validateChatAccess<ChatRoomProps["chat"] & {
    organization_id: string;
    user_id: string;
  }>(supabase, id, user.id, {
    expectedOrgId: activeContext.organization.id,
    verifiedMembership: {
      orgId: activeContext.organization.id,
      role: activeContext.role,
    },
    authorOnly: true,
    selectFields:
      "id, product_name, product_description, status, score, evaluation_outcome, ai_feedback",
    context: "ChatDetailPage:validateChat",
  });
  if (!chatCheck.ok) {
    if (chatCheck.response.status >= 500) throw new Error("Unable to load simulation");
    notFound();
  }
  const chat = chatCheck.chat;
  const planTier = activeContext.organization.plan_tier;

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
