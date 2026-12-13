import { createServerSupabaseClient } from "@/utils/supabase/server";
import { Navbar } from "@/components/layout/Navbar";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { getActiveOrganization } from "@/lib/tenant";
import { userHasPassword } from "@/lib/auth/has-password";

export default async function PricingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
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

  const userName =
    (user.user_metadata?.full_name as string) ||
    (user.user_metadata?.name as string) ||
    undefined;

  const activeContext = await getActiveOrganization(
    supabase,
    user.id,
    user.email,
    userName
  );

  if (!activeContext) {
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

      <main
        className={`flex-1 flex flex-col min-w-0 min-h-0 h-full bg-[var(--surface-canvas)] overflow-hidden ${
          activeContext.role === "owner" || activeContext.role === "admin"
            ? "pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-0"
            : ""
        }`}
      >
        {children}
      </main>
    </div>
  );
}
