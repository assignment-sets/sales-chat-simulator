import { Navbar } from "@/components/layout/Navbar";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { getRequestOrgContext } from "@/lib/server-context";
import { userHasPassword } from "@/lib/auth/has-password";

export default async function PricingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, userName, activeContext } = await getRequestOrgContext();

  if (!user || !activeContext) {
    return (
      <div className="public-surface min-h-dvh flex flex-col">
        <PublicHeader activePath="/pricing" />
        <main className="flex-1 flex flex-col">
          {children}
        </main>
        <PublicFooter />
      </div>
    );
  }

  return (
    <div className="h-screen h-dvh max-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col font-sans overflow-hidden">
      <Navbar
        userEmail={user.email}
        userName={userName}
        hasPassword={userHasPassword(user)}
        activeOrg={activeContext.organization}
        activeRole={activeContext.role}
        organizations={activeContext.allOrganizations}
        isDashboard={false}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 h-full bg-[var(--surface-canvas)] overflow-hidden">
        {children}
      </main>
    </div>
  );
}
