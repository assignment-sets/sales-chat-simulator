import React from "react";

export interface AvatarProps {
  name?: string;
  size?: "sm" | "md" | "lg";
  variant?: "subtle" | "ink";
  className?: string;
}

export function Avatar({
  name = "U",
  size = "md",
  variant = "subtle",
  className = "",
}: AvatarProps) {
  const trimmed = (name || "U").trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const initial =
    parts.length >= 2 && !trimmed.includes("@")
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : trimmed.charAt(0).toUpperCase();

  const sizeStyles = {
    sm: "w-7 h-7 text-xs",
    md: "w-9 h-9 text-sm",
    lg: "w-11 h-11 text-base",
  };

  const variantStyles = {
    subtle: "bg-zinc-100 border border-zinc-200 text-zinc-900",
    ink: "bg-[var(--surface-ink)] border border-transparent text-[var(--surface-canvas)]",
  };

  return (
    <div
      className={`rounded-full font-semibold flex items-center justify-center select-none shrink-0 ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      title={name}
    >
      <bdi>{initial}</bdi>
    </div>
  );
}
