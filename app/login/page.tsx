"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useTransition, Suspense, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { login } from "@/app/auth/actions";
import { AuthToastWatcher } from "@/components/auth/AuthToastWatcher";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { AuthShowcasePanel } from "@/components/auth/AuthShowcasePanel";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { Loader } from "@/components/ui/Loader";
import { LearnMoreChevron } from "@/components/public/transitions";
import { createClient } from "@/utils/supabase/client";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "";
  const next = sanitizeRelativeRedirect(rawNext, "");
  const initialEmail = searchParams.get("email") || "";
  const [isPending, startTransition] = useTransition();
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const target = sanitizeRelativeRedirect(rawNext);
        router.replace(target);
      }
    });
  }, [rawNext, router]);

  const registerQuery = new URLSearchParams({
    ...(next ? { next } : {}),
    ...(initialEmail ? { email: initialEmail } : {}),
  }).toString();
  const registerHref = registerQuery ? `/register?${registerQuery}` : "/register";

  const forgotQuery = new URLSearchParams({
    ...(next ? { next } : {}),
    ...(initialEmail ? { email: initialEmail } : {}),
  }).toString();
  const forgotHref = forgotQuery ? `/forgot-password?${forgotQuery}` : "/forgot-password";

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      await login(formData);
    });
  };

  return (
    <>
      <GoogleAuthButton mode="signin" next={next} disabled={isPending} />

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center" aria-hidden="true">
          <div className="w-full border-t border-[var(--border-subtle)]" />
        </div>
        <div className="relative flex justify-center text-[13px]">
          <span className="bg-[var(--surface-canvas)] px-2.5 text-[var(--ink-muted)]">
            or continue with email
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {next && <input type="hidden" name="next" value={next} />}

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
            className="h-11 px-3.5 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-150 focus:outline-none focus:bg-[var(--surface-canvas)] focus:border-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 disabled:opacity-50"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="password"
              className="text-[13px] font-medium text-[var(--ink-primary)] select-none"
            >
              Password
            </label>
            <Link
              href={forgotHref}
              className="text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline-offset-4 hover:underline transition-colors public-focus rounded-sm"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
              disabled={isPending}
              className="w-full h-11 ps-3.5 pe-11 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-150 focus:outline-none focus:bg-[var(--surface-canvas)] focus:border-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 end-0 w-11 inline-flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer public-focus rounded-e-xl"
            >
              <span
                className="t-icon-swap"
                data-state={showPassword ? "b" : "a"}
                aria-hidden="true"
              >
                <span className="t-icon" data-icon="a">
                  <Eye size={16} strokeWidth={1.75} absoluteStrokeWidth />
                </span>
                <span className="t-icon" data-icon="b">
                  <EyeOff size={16} strokeWidth={1.75} absoluteStrokeWidth />
                </span>
              </span>
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="t-learn w-full mt-2 inline-flex items-center justify-center gap-1.5 h-11 ps-6 pe-5 rounded-full bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-on-solid)] text-[14px] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:pointer-events-none select-none public-focus"
        >
          {isPending ? (
            <Loader size="sm" tone="current" srLabel="Signing in" />
          ) : (
            <>
              <span>Sign in</span>
              <LearnMoreChevron />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] flex flex-col items-center gap-1.5 text-center text-[13px] text-[var(--ink-secondary)]">
        <p>
          Don&apos;t have an account?{" "}
          <Link
            href={registerHref}
            className="font-semibold text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            Create an account
          </Link>
        </p>
        <p className="text-[12px] text-[var(--ink-muted)]">
          Need another verification link?{" "}
          <Link
            href="/resend-verification"
            className="font-medium text-[var(--ink-secondary)] underline-offset-4 hover:underline hover:text-[var(--ink-primary)] public-focus"
          >
            Resend email
          </Link>
        </p>
      </div>
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthPageShell aside={<AuthShowcasePanel mode="login" />}>
      <Suspense fallback={null}>
        <AuthToastWatcher />
      </Suspense>


      <h1 className="public-heading text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--ink-primary)] mb-1.5">
        Welcome back
      </h1>
      <p className="public-prose text-[14px] leading-[1.55] text-[var(--ink-secondary)] mb-6">
        Sign in to continue practicing.
      </p>

      <Suspense fallback={<div className="h-56" />}>
        <LoginForm />
      </Suspense>
    </AuthPageShell>
  );
}
