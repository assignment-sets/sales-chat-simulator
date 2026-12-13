import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";

export default function NotFound() {
  return (
    <div className="public-surface min-h-screen flex flex-col">
      <PublicHeader />

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-20">
        <div className="max-w-md w-full text-center space-y-5">
          <div className="text-[64px] font-semibold tracking-[-0.04em] leading-none text-[var(--ink-primary)] tabular-nums">
            404
          </div>
          <h1 className="public-heading text-2xl font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Page not found
          </h1>
          <p className="public-prose text-[15px] text-[var(--ink-secondary)] leading-[1.6]">
            The page or simulation you requested does not exist or has moved.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center justify-center h-10 px-5 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] text-[14px] font-medium hover:opacity-90 transition-opacity duration-150 public-focus"
            >
              Back to home
            </Link>
            <Link
              href="/chats"
              className="inline-flex items-center justify-center h-10 px-5 rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] text-[14px] font-medium hover:bg-[var(--surface-subtle)] transition-colors duration-150 public-focus"
            >
              Open practice
            </Link>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
