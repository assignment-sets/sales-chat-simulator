import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { getActiveOrganization } from "@/lib/tenant";
import { userHasPassword } from "@/lib/auth/has-password";
import { SettingsView } from "@/components/settings/SettingsView";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const userName =
    (user.user_metadata?.full_name as string) ||
    (user.user_metadata?.name as string) ||
    "";

  const activeContext = await getActiveOrganization(
    supabase,
    user.id,
    user.email,
    userName || undefined
  );

  const resolvedParams = await searchParams;
  const rawSection = Array.isArray(resolvedParams.section)
    ? resolvedParams.section[0]
    : resolvedParams.section;

  return (
    <SettingsView
      userId={user.id}
      userEmail={user.email || ""}
      userName={userName}
      hasPassword={userHasPassword(user)}
      organization={activeContext?.organization}
      userRole={activeContext?.role}
      totalWorkspacesCount={activeContext?.allOrganizations.length ?? 0}
      initialSection={rawSection}
    />
  );
}
