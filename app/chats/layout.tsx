import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getRequestOrgContext } from "@/lib/server-context";
import { userHasPassword } from "@/lib/auth/has-password";
import { constructPrivateMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructPrivateMetadata(
  "Simulations",
  "Interactive live chat sales objection drills and real-time AI prospect simulations."
);

export default async function ChatsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user, userName, activeContext } =
    await getRequestOrgContext();

  if (!user) {
    redirect("/login");
  }

  let chatsQuery = supabase
    .from("chats")
    .select("id, product_name, product_description, status, created_at, organization_id, user_id")
    .order("created_at", { ascending: false });

  if (activeContext) {
    // Personal practice sidebar: every user strictly sees their own simulations in the active org
    chatsQuery = chatsQuery
      .eq("organization_id", activeContext.organization.id)
      .eq("user_id", user.id);
  } else {
    chatsQuery = chatsQuery.eq("user_id", user.id);
  }

  const { data: chats } = await chatsQuery;

  return (
    <AppShell
      userEmail={user.email}
      userName={userName}
      hasPassword={userHasPassword(user)}
      chats={chats || []}
      activeOrg={activeContext?.organization}
      activeRole={activeContext?.role}
      organizations={activeContext?.allOrganizations || []}
    >
      {children}
    </AppShell>
  );
}
