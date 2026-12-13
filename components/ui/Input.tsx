import React, { forwardRef } from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, className = "", id, ...props }, ref) => {
    const inputId = id || props.name;

    return (
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-semibold text-zinc-700 select-none"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`h-10 px-3.5 bg-[var(--surface-subtle)] border rounded-xl text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:outline-none focus:bg-[var(--surface-canvas)] focus:ring-2 focus:ring-[var(--ink-primary)]/10 focus:border-[var(--ink-primary)] ${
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

Input.displayName = "Input";
