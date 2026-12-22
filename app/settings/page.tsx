import { redirect } from "next/navigation";
import { getRequestOrgContext } from "@/lib/server-context";
import { userHasPassword } from "@/lib/auth/has-password";
import { SettingsView } from "@/components/settings/SettingsView";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { user, userName, activeContext } = await getRequestOrgContext();

  if (!user) {
    redirect("/login");
  }

  const resolvedParams = await searchParams;
  const rawSection = Array.isArray(resolvedParams.section)
    ? resolvedParams.section[0]
    : resolvedParams.section;

  return (
    <SettingsView
      userId={user.id}
      userEmail={user.email || ""}
      userName={userName || ""}
      hasPassword={userHasPassword(user)}
      organization={activeContext?.organization}
      userRole={activeContext?.role}
      totalWorkspacesCount={activeContext?.allOrganizations.length ?? 0}
      initialSection={rawSection}
    />
  );
}
