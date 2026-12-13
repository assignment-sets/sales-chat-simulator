"use client";

import React, { useState } from "react";
import { Copy, Check } from "lucide-react";
import { notify } from "@/lib/toast";

interface CopyEmailButtonProps {
  email: string;
  label?: string;
}

export function CopyEmailButton({
  email,
  label = "Copy address",
}: CopyEmailButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      notify.success("Email copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error("Failed to copy email");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${email} to clipboard`}
      className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[13px] font-medium rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer whitespace-nowrap public-focus"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-[var(--ink-primary)]" aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
