import React, { forwardRef } from "react";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, helperText, className = "", id, ...props }, ref) => {
    const textareaId = id || props.name;

    return (
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={textareaId}
            className="text-xs font-semibold text-zinc-700 select-none"
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          className={`min-h-[96px] p-3 bg-[var(--surface-subtle)] border rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:outline-none focus:bg-[var(--surface-canvas)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 focus:border-[var(--ink-primary)] resize-y ${
            error
              ? "border-red-400 focus:border-red-600 focus:ring-red-100 bg-red-50/20"
              : "border-[var(--border-default)]"
          } ${className}`}
          {...props}
        />
        {error ? (
          <p className="text-xs text-red-600">{error}</p>
        ) : helperText ? (
          <p className="text-xs text-zinc-500">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
