import React, { forwardRef } from "react";

import { Loader } from "@/components/ui/Loader";

export type ButtonVariant = "primary" | "outline" | "soft" | "destructive" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonShape = "pill" | "rounded";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = "primary",
      size = "md",
      shape = "pill",
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className = "",
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "inline-flex flex-row items-center justify-center font-medium transition-colors tap-highlight-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer whitespace-nowrap shrink-0 [&_svg]:shrink-0 [&_svg]:inline-block";

    const variantStyles: Record<ButtonVariant, string> = {
      primary: "bg-[var(--surface-ink)] text-[var(--surface-canvas)] hover:opacity-90 active:opacity-85",
      outline: "bg-[var(--surface-canvas)] text-[var(--ink-primary)] border border-[var(--border-default)] hover:bg-[var(--surface-subtle)] active:bg-[var(--surface-muted)]",
      soft: "bg-[var(--surface-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] active:opacity-90",
      destructive: "bg-[var(--danger-surface-subtle)] text-[var(--danger-text)] border border-red-200 hover:bg-red-100 active:bg-red-200",
      ghost: "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] active:bg-[var(--surface-muted)]",
    };

    const hasLeadingIcon = Boolean(isLoading || leftIcon);
    const hasTrailingIcon = Boolean(!isLoading && rightIcon);
    const sizeStyles: Record<ButtonSize, string> = {
      sm: hasLeadingIcon && !hasTrailingIcon
        ? "h-8 ps-2.5 pe-3.5 text-xs gap-1.5"
        : hasTrailingIcon && !hasLeadingIcon
          ? "h-8 ps-3.5 pe-2.5 text-xs gap-1.5"
          : "h-8 px-3 text-xs gap-1.5",
      md: hasLeadingIcon && !hasTrailingIcon
        ? "h-10 ps-3.5 pe-4 text-sm gap-2"
        : hasTrailingIcon && !hasLeadingIcon
          ? "h-10 ps-4 pe-3.5 text-sm gap-2"
          : "h-10 px-4 text-sm gap-2",
      lg: hasLeadingIcon && !hasTrailingIcon
        ? "h-12 ps-5 pe-6 text-base gap-2.5"
        : hasTrailingIcon && !hasLeadingIcon
          ? "h-12 ps-6 pe-5 text-base gap-2.5"
          : "h-12 px-6 text-base gap-2.5",
    };

    const shapeStyles: Record<ButtonShape, string> = {
      pill: "rounded-full",
      rounded: "rounded-xl",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${shapeStyles[shape]} ${className}`}
        {...props}
      >
        {isLoading && <Loader size="sm" tone="current" decorative />}
        {!isLoading && leftIcon && (
          <span className="inline-flex shrink-0 items-center justify-center">
            {leftIcon}
          </span>
        )}
        {children}
        {!isLoading && rightIcon && (
          <span className="inline-flex shrink-0 items-center justify-center">
            {rightIcon}
          </span>
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
