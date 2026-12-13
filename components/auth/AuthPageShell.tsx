import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { BrandLogo } from "@/components/brand/BrandLogo";

export interface AuthPageShellProps {
  children?: React.ReactNode;
  aside?: React.ReactNode;
  maxWidth?: "sm" | "md";
  backHref?: string;
  backLabel?: string;
}

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors duration-150 select-none public-focus rounded-sm"
    >
      <ArrowLeft
        className="w-3.5 h-3.5 rtl:-scale-x-100"
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
      />
      <span>{label}</span>
    </Link>
  );
}

/**
 * Full-viewport split screen: the form lives directly on the page canvas,
 * the ink showcase is the other half of the page (flush to the viewport
 * edges), so there is no "card beside a card" and nothing overflows 100dvh.
 */
function SplitAuthShell({
  children,
  aside,
  backHref,
  backLabel,
}: Required<Pick<AuthPageShellProps, "backHref" | "backLabel">> & {
  children?: React.ReactNode;
  aside: React.ReactNode;
}) {
  return (
    <div className="public-surface min-h-dvh grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="min-w-0 flex flex-col min-h-dvh px-6 sm:px-10 xl:px-14">
        <header className="flex items-center justify-between gap-4 h-16 sm:h-[72px] shrink-0">
          <Link
            href="/"
            className="inline-flex items-center gap-2 group select-none public-focus rounded-md"
            title="Chat2Sell Home"
          >
            <BrandLogo
              variant="icon"
              size={26}
              priority
              ariaHidden
              className="group-hover:opacity-90 transition-opacity"
            />
            <span className="font-semibold text-[var(--ink-primary)] text-[15px] tracking-[-0.02em]">
              Chat2Sell
            </span>
          </Link>
          <BackLink href={backHref} label={backLabel} />
        </header>

        <main className="flex-1 flex flex-col justify-center py-6">
          <div className="w-full max-w-[380px] mx-auto">{children}</div>
        </main>

        <footer className="h-14 shrink-0 flex items-center justify-between gap-4 text-[12px] text-[var(--ink-muted)]">
          <span>© {new Date().getFullYear()} Chat2Sell</span>
          <nav aria-label="Legal" className="flex items-center gap-5">
            <Link href="/terms" className="hover:text-[var(--ink-primary)] transition-colors public-focus rounded-sm">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-[var(--ink-primary)] transition-colors public-focus rounded-sm">
              Privacy
            </Link>
          </nav>
        </footer>
      </div>

      {aside}
    </div>
  );
}

export function AuthPageShell({
  children,
  aside,
  maxWidth = "sm",
  backHref = "/",
  backLabel = "Back to home",
}: AuthPageShellProps) {
  if (aside) {
    return (
      <SplitAuthShell aside={aside} backHref={backHref} backLabel={backLabel}>
        {children}
      </SplitAuthShell>
    );
  }

  const maxWidthClass = maxWidth === "md" ? "max-w-md" : "max-w-sm";

  return (
    <div className="public-surface min-h-screen flex flex-col">
      <PublicHeader />

      <main className="relative flex-1 flex flex-col justify-center items-center px-5 sm:px-8 py-10 sm:py-14 overflow-hidden">
        <SubtleGridPattern className="opacity-70" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-radial-wash"
        />

        <div className={`relative w-full ${maxWidthClass}`}>
          <div className="mb-5">
            <BackLink href={backHref} label={backLabel} />
          </div>

          <div className="w-full rounded-[24px] p-2 bg-[var(--surface-subtle)] surface-elevated">
            <div className="w-full rounded-[16px] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] p-7 sm:p-8">
              {children}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
