import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { getRequestOrgContext } from "@/lib/server-context";
import { userHasPassword } from "@/lib/auth/has-password";
import { constructPrivateMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructPrivateMetadata(
  "Dashboard",
  "Sales team performance metrics, win/loss rates, and objection handling analytics."
);

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, userName, activeContext } = await getRequestOrgContext();

  if (!user) {
    redirect("/login");
  }

  if (!activeContext) {
    redirect("/chats");
  }

  // Restrict dashboard access to organization owners and admins
  if (activeContext.role !== "owner" && activeContext.role !== "admin") {
    redirect("/chats");
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-subtle)] text-[var(--ink-primary)] flex flex-col font-sans">
      <Navbar
        userEmail={user.email}
        userName={userName}
        hasPassword={userHasPassword(user)}
        activeOrg={activeContext.organization}
        activeRole={activeContext.role}
        organizations={activeContext.allOrganizations}
        isDashboard={true}
      />

      <main className="flex-1 flex flex-col min-w-0 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:pb-0">
        {children}
      </main>
    </div>
  );
}
