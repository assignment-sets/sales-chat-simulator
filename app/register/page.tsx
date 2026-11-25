"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useTransition, Suspense, useState, useEffect } from "react";
import { signup } from "@/app/auth/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ArrowRight } from "lucide-react";
import { AuthToastWatcher } from "@/components/auth/AuthToastWatcher";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { createClient } from "@/utils/supabase/client";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";
import {
  validatePassword,
  PASSWORD_REQUIREMENT_HINT,
} from "@/lib/validation/password";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "";
  const next = sanitizeRelativeRedirect(rawNext, "");
  const initialEmail = searchParams.get("email") || "";
  const [isPending, startTransition] = useTransition();
  const [password, setPassword] = useState("");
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

      <div className="relative my-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-zinc-200" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-white px-2 text-zinc-400">or register with email</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {next && <input type="hidden" name="next" value={next} />}
        <Input
          id="fullName"
          name="fullName"
          type="text"
          label="Full Name"
          placeholder="e.g. Alex Morgan"
          required
          autoComplete="name"
          disabled={isPending}
        />

        <Input
          id="email"
          name="email"
          type="email"
          label="Email Address"
          placeholder="name@company.com"
          defaultValue={initialEmail}
          required
          autoComplete="email"
          disabled={isPending}
        />

        <div className="flex flex-col gap-2">
          <Input
            id="password"
            name="password"
            type="password"
            label="Password"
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
            error={clientError || undefined}
          />
          <PasswordRequirements password={password} />
        </div>

        <Button
          type="submit"
          size="md"
          className="w-full mt-2 font-semibold"
          isLoading={isPending}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          {isPending ? "Creating account..." : "Get Started"}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-zinc-500">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="font-semibold text-zinc-900 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}

export default function RegisterPage() {
  return (
    <AuthPageShell>
      <Suspense fallback={null}>
        <AuthToastWatcher />
      </Suspense>

      <Link
        href="/"
        className="inline-flex items-center gap-2 mb-6 group select-none"
        title="Chat2Sell Home"
      >
        <BrandLogo variant="icon" size={36} priority ariaHidden className="group-hover:opacity-90 transition-opacity" />
        <span className="font-semibold text-zinc-900 text-base tracking-tight group-hover:text-zinc-700 transition-colors">
          Chat2Sell
        </span>
      </Link>

      <h1 className="text-xl font-bold text-zinc-900 mb-1">Create your account</h1>
      <p className="text-xs text-zinc-500 mb-6">
        Start practicing high-stakes sales conversations with AI buyers.
      </p>

      <Suspense fallback={<div className="h-64 animate-pulse bg-zinc-100 rounded-2xl" />}>
        <RegisterForm />
      </Suspense>
    </AuthPageShell>
  );
}
