"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  className?: string;
}

/**
 * Overshoot-spring switch (`27-toggle`).
 * Defers `.is-init` until the first click so load never triggers the off keyframe.
 */
export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  className,
}: ToggleSwitchProps) {
  const [initialized, setInitialized] = useState(false);

  const handleToggle = () => {
    if (!initialized) setInitialized(true);
    onChange(!checked);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-on={checked ? "true" : "false"}
      onClick={handleToggle}
      className={cn(
        "t-toggle relative inline-flex items-center w-[38px] h-[22px] p-[3px] rounded-full shrink-0 cursor-pointer public-focus",
        initialized && "is-init",
        checked ? "bg-[var(--accent-solid)]" : "bg-[var(--border-default)]",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="t-toggle-thumb block w-4 h-4 rounded-full bg-[var(--surface-canvas)] shadow-xs"
      />
    </button>
  );
}
