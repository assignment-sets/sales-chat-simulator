import React from "react";
import Link from "next/link";
import { LearnMoreChevron } from "@/components/public/transitions";
import { cn } from "@/lib/utils";

export interface PublicCtaLinkProps {
  href: string;
  children: React.ReactNode;
  variant?: "accent" | "ink";
  size?: "sm" | "md" | "lg";
  showChevron?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PublicCtaLinkProps["size"]>, { withChevron: string; plain: string }> = {
  sm: {
    withChevron: "h-9 ps-4 pe-3 gap-1 text-[13px]",
    plain: "h-9 px-4 text-[13px]",
  },
  md: {
    withChevron: "h-10 ps-5 pe-4 gap-1.5 text-[13px]",
    plain: "h-10 px-5 text-[13px]",
  },
  lg: {
    withChevron: "h-11 ps-6 pe-5 gap-1.5 text-[14px]",
    plain: "h-11 px-6 text-[14px]",
  },
};

/**
 * Selective primary public branding CTA with warm ember underglow, subtle
 * dimensional bevel, and diagonal hover sheen. Never used inside the auth wall.
 */
export function PublicCtaLink({
  href,
  children,
  variant = "accent",
  size = "lg",
  showChevron = true,
  className,
}: PublicCtaLinkProps) {
  const paddingClass = showChevron
    ? SIZE_CLASSES[size].withChevron
    : SIZE_CLASSES[size].plain;

  return (
    <Link
      href={href}
      className={cn(
        "t-learn t-cta-ember whitespace-nowrap public-focus tap-highlight-none select-none",
        variant === "ink" ? "t-cta-ember--ink" : "t-cta-ember--accent",
        size === "sm" && "t-cta-ember--sm",
        className
      )}
    >
      <span className={cn("t-cta-ember-face font-medium", paddingClass)}>
        <span>{children}</span>
        {showChevron && <LearnMoreChevron />}
      </span>
    </Link>
  );
}
