"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useTransition } from "react";
import { ArrowLeft } from "lucide-react";
import { resendVerificationEmail } from "@/app/auth/actions";
import { AuthToastWatcher } from "@/components/auth/AuthToastWatcher";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { AuthShowcasePanel } from "@/components/auth/AuthShowcasePanel";
import { Loader } from "@/components/ui/Loader";
import { LearnMoreChevron } from "@/components/public/transitions";

function ResendVerificationForm() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      await resendVerificationEmail(formData);
    });
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="email"
            className="text-[13px] font-medium text-[var(--ink-primary)] select-none"
          >
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            placeholder="name@company.com"
            defaultValue={initialEmail}
            required
            autoComplete="email"
            disabled={isPending}
            className="h-11 px-3.5 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-(--duration-quick) ease-(--ease-out) focus:outline-none focus:bg-[var(--surface-canvas)] focus:border-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 disabled:opacity-50"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="t-learn w-full mt-2 inline-flex items-center justify-center gap-1.5 h-11 ps-6 pe-5 rounded-full bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-on-solid)] text-[14px] font-medium transition-colors duration-(--duration-quick) ease-(--ease-out) cursor-pointer disabled:opacity-60 disabled:pointer-events-none select-none public-focus"
        >
          {isPending ? (
            <Loader size="sm" tone="current" srLabel="Sending verification link" />
          ) : (
            <>
              <span>Resend verification link</span>
              <LearnMoreChevron />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-center text-[13px] text-[var(--ink-secondary)]">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] transition-colors duration-(--duration-quick) ease-(--ease-out) public-focus rounded-sm"
        >
          <ArrowLeft
            className="w-3.5 h-3.5 rtl:-scale-x-100 shrink-0"
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
          />
          <span>Back to sign in</span>
        </Link>
      </div>
    </>
  );
}

export default function ResendVerificationPage() {
  return (
    <AuthPageShell aside={<AuthShowcasePanel mode="login" />}>
      <Suspense fallback={null}>
        <AuthToastWatcher />
      </Suspense>

      <h1 className="public-heading text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--ink-primary)] mb-1.5">
        Resend verification
      </h1>
      <p className="public-prose text-[14px] leading-[1.55] text-[var(--ink-secondary)] mb-6">
        Didn&apos;t receive your signup confirmation email? Enter your address to request a new link.
      </p>

      <Suspense fallback={<div className="h-44" />}>
        <ResendVerificationForm />
      </Suspense>
    </AuthPageShell>
  );
}
