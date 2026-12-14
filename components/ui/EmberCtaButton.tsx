import React from "react";
import { LearnMoreChevron } from "@/components/public/transitions";
import { cn } from "@/lib/utils";

export interface EmberCtaButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: React.ReactNode;
  variant?: "accent" | "ink";
  size?: "sm" | "md" | "lg";
  leadingIcon?: React.ReactNode;
  showChevron?: boolean;
}

const SIZE_CLASSES: Record<
  NonNullable<EmberCtaButtonProps["size"]>,
  { withChevron: string; withLeadingAndChevron: string; withLeadingOnly: string; plain: string }
> = {
  sm: {
    withChevron: "h-9 ps-4 pe-3 gap-1 text-[13px]",
    withLeadingAndChevron: "h-9 ps-3.5 pe-3 gap-1.5 text-[13px]",
    withLeadingOnly: "h-9 ps-3.5 pe-4 gap-1.5 text-[13px]",
    plain: "h-9 px-4 text-[13px]",
  },
  md: {
    withChevron: "h-10 ps-5 pe-4 gap-1.5 text-[13px]",
    withLeadingAndChevron: "h-10 ps-4 pe-3.5 gap-2 text-[13px]",
    withLeadingOnly: "h-10 ps-4 pe-5 gap-2 text-[13px]",
    plain: "h-10 px-5 text-[13px]",
  },
  lg: {
    withChevron: "h-11 ps-6 pe-5 gap-1.5 text-[14px]",
    withLeadingAndChevron: "h-11 ps-5 pe-4 gap-2 text-[14px]",
    withLeadingOnly: "h-11 ps-5 pe-6 gap-2 text-[14px]",
    plain: "h-11 px-6 text-[14px]",
  },
};

/**
 * Primary Brand Ember button sharing the exact `.t-cta-ember` animated underglow,
 * beveled face, diagonal hover sheen, and spreading chevron as `PublicCtaLink`.
 */
export function EmberCtaButton({
  children,
  variant = "accent",
  size = "lg",
  leadingIcon,
  showChevron = true,
  className,
  type = "button",
  ...props
}: EmberCtaButtonProps) {
  const sizeTier = SIZE_CLASSES[size];
  const paddingClass = leadingIcon
    ? showChevron
      ? sizeTier.withLeadingAndChevron
      : sizeTier.withLeadingOnly
    : showChevron
      ? sizeTier.withChevron
      : sizeTier.plain;

  return (
    <button
      type={type}
      className={cn(
        "t-learn t-cta-ember whitespace-nowrap cursor-pointer app-focus tap-highlight-none select-none disabled:opacity-60 disabled:pointer-events-none",
        variant === "ink" ? "t-cta-ember--ink" : "t-cta-ember--accent",
        size === "sm" && "t-cta-ember--sm",
        className
      )}
      {...props}
    >
      <span className={cn("t-cta-ember-face font-medium", paddingClass)}>
        {leadingIcon}
        <span>{children}</span>
        {showChevron && <LearnMoreChevron />}
      </span>
    </button>
  );
}
