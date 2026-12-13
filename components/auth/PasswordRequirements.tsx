"use client";

import React from "react";
import { Check } from "lucide-react";
import { validatePassword } from "@/lib/validation/password";
import { cn } from "@/lib/utils";

interface PasswordRequirementsProps {
  password: string;
  className?: string;
  showOnlyWhenStarted?: boolean;
}

export function PasswordRequirements({
  password,
  className = "",
  showOnlyWhenStarted = true,
}: PasswordRequirementsProps) {
  if (showOnlyWhenStarted && !password) {
    return null;
  }

  const { details, isValid } = validatePassword(password);
  const metCount = details.filter((d) => d.met).length;

  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-xs space-y-2.5",
        className
      )}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-[var(--ink-primary)] text-[12px]">
          Password strength
        </span>
        <span
          className={cn(
            "text-[12px] font-medium tabular-nums",
            isValid ? "text-[var(--accent-text)]" : "text-[var(--ink-muted)]"
          )}
        >
          {isValid ? "Strong" : `${metCount} / ${details.length}`}
        </span>
      </div>

      {/* 4-segment strength bar */}
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {details.map((req, idx) => (
          <span
            key={req.id}
            className={cn(
              "h-1 rounded-full transition-colors duration-(--duration-quick) ease-(--ease-out)",
              idx < metCount
                ? isValid
                  ? "bg-[var(--accent-indicator)]"
                  : "bg-[var(--ink-primary)]"
                : "bg-[var(--border-subtle)]"
            )}
          />
        ))}
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
        {details.map((req) => (
          <li
            key={req.id}
            className={cn(
              "flex items-center gap-1.5 transition-colors duration-150 text-[12px]",
              req.met
                ? "text-[var(--ink-primary)] font-medium"
                : "text-[var(--ink-muted)]"
            )}
          >
            {req.met ? (
              <Check
                size={13}
                strokeWidth={2}
                absoluteStrokeWidth
                className="text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
            ) : (
              <span
                className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--border-default)]" />
              </span>
            )}
            <span>{req.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
