"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useTransition, Suspense, useState, useEffect } from "react";
import { Eye, EyeOff } from "lucide-react";
import { signup } from "@/app/auth/actions";
import { AuthToastWatcher } from "@/components/auth/AuthToastWatcher";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { AuthShowcasePanel } from "@/components/auth/AuthShowcasePanel";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { Loader } from "@/components/ui/Loader";
import { LearnMoreChevron } from "@/components/public/transitions";
import { createClient } from "@/utils/supabase/client";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";
import {
  validatePassword,
  PASSWORD_REQUIREMENT_HINT,
} from "@/lib/validation/password";
import { cn } from "@/lib/utils";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "";
  const next = sanitizeRelativeRedirect(rawNext, "");
  const initialEmail = searchParams.get("email") || "";
  const [isPending, startTransition] = useTransition();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const target = sanitizeRelativeRedirect(rawNext);
        router.replace(target);
      }
    });
  }, [rawNext, router]);

  const loginQuery = new URLSearchParams({
    ...(next ? { next } : {}),
    ...(initialEmail ? { email: initialEmail } : {}),
  }).toString();
  const loginHref = loginQuery ? `/login?${loginQuery}` : "/login";

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { isValid, errors } = validatePassword(password);
    if (!isValid) {
      setClientError(errors[0] || PASSWORD_REQUIREMENT_HINT);
      return;
    }
    setClientError(null);

    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      await signup(formData);
    });
  };

  return (
    <>
      <GoogleAuthButton mode="signup" next={next} disabled={isPending} />

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center" aria-hidden="true">
          <div className="w-full border-t border-[var(--border-subtle)]" />
        </div>
        <div className="relative flex justify-center text-[13px]">
          <span className="bg-[var(--surface-canvas)] px-2.5 text-[var(--ink-muted)]">
            or register with email
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {next && <input type="hidden" name="next" value={next} />}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="fullName"
            className="text-[13px] font-medium text-[var(--ink-primary)] select-none"
          >
            Full name
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            placeholder="Alex Morgan"
            required
            autoComplete="name"
            disabled={isPending}
            className="h-11 px-3.5 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-150 focus:outline-none focus:bg-[var(--surface-canvas)] focus:border-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 disabled:opacity-50"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="email"
            className="text-[13px] font-medium text-[var(--ink-primary)] select-none"
          >
            Work email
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

        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="password"
              className="text-[13px] font-medium text-[var(--ink-primary)] select-none"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="At least 8 characters"
                required
                minLength={8}
                autoComplete="new-password"
                disabled={isPending}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (clientError) setClientError(null);
                }}
                aria-invalid={Boolean(clientError)}
                className={cn(
                  "w-full h-11 ps-3.5 pe-11 bg-[var(--surface-subtle)] border rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-150 focus:outline-none focus:bg-[var(--surface-canvas)] focus:ring-2 disabled:opacity-50",
                  clientError
                    ? "border-[var(--accent-solid)] focus:border-[var(--accent-solid)] focus:ring-[var(--accent-solid)]/15"
                    : "border-[var(--border-default)] focus:border-[var(--ink-primary)] focus:ring-[var(--ink-primary)]/10"
                )}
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
            {clientError && (
              <p className="text-[12px] font-medium text-[var(--accent-text)]">
                {clientError}
              </p>
            )}
          </div>

          <PasswordRequirements password={password} />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="t-learn w-full mt-2 inline-flex items-center justify-center gap-1.5 h-11 ps-6 pe-5 rounded-full bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-on-solid)] text-[14px] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:pointer-events-none select-none public-focus"
        >
          {isPending ? (
            <Loader size="sm" tone="current" srLabel="Creating account" />
          ) : (
            <>
              <span>Create account</span>
              <LearnMoreChevron />
            </>
          )}
        </button>
      </form>

      <p className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-center text-[13px] text-[var(--ink-secondary)]">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="font-semibold text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}

export default function RegisterPage() {
  return (
    <AuthPageShell aside={<AuthShowcasePanel mode="register" />}>
      <Suspense fallback={null}>
        <AuthToastWatcher />
      </Suspense>


      <h1 className="public-heading text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--ink-primary)] mb-1.5">
        Create your account
      </h1>
      <p className="public-prose text-[14px] leading-[1.55] text-[var(--ink-secondary)] mb-6">
        Start drilling buyer objections free.
      </p>

      <Suspense fallback={<div className="h-64" />}>
        <RegisterForm />
      </Suspense>
    </AuthPageShell>
  );
}
