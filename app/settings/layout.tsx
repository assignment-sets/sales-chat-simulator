import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { getRequestOrgContext } from "@/lib/server-context";
import { userHasPassword } from "@/lib/auth/has-password";
import { constructPrivateMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructPrivateMetadata(
  "Settings",
  "Manage your account security, privacy, workspace preferences, billing, and team members."
);

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, userName, activeContext } = await getRequestOrgContext();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col font-sans">
      <Navbar
        userEmail={user.email}
        userName={userName}
        hasPassword={userHasPassword(user)}
        activeOrg={activeContext?.organization}
        activeRole={activeContext?.role}
        organizations={activeContext?.allOrganizations || []}
        isDashboard={false}
      />

      <main className="flex-1 flex flex-col min-w-0 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:pb-16">
        {children}
      </main>
    </div>
  );
}
