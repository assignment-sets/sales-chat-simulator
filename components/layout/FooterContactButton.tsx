"use client";

import React, { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { notify } from "@/lib/toast";
import { SuccessCheckMark, TextSwap } from "@/components/public/transitions";

const SUPPORT_EMAIL = "support@chat2sell.in";

/**
 * Interactive support email copy pill with `transitions.dev` icon-swap,
 * stroke-drawn success check, and zero-shift text-swap feedback.
 */
export function FooterContactButton() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      notify.success("Email copied to clipboard");
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {
      notify.error("Failed to copy email");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${SUPPORT_EMAIL} to clipboard`}
      className="public-footer-pill rounded-full h-9 ps-3.5 pe-4 inline-flex items-center gap-2 text-[13px] font-medium tap-highlight-none cursor-pointer select-none whitespace-nowrap"
    >
      <span
        className="t-icon-swap shrink-0"
        data-state={copied ? "b" : "a"}
        aria-hidden="true"
      >
        <span className="t-icon" data-icon="a">
          <Copy
            size={14}
            strokeWidth={1.75}
            absoluteStrokeWidth
            className="text-[var(--ink-on-dark-muted)]"
          />
        </span>
        <span className="t-icon" data-icon="b">
          <SuccessCheckMark
            active={copied}
            size={14}
            className="text-[var(--accent-text-on-ink)] [--check-y-amount:4px] [--check-rotate-from:35deg] [--check-blur-from:2px]"
          />
        </span>
      </span>

      <span className="inline-grid text-start">
        <span className="col-start-1 row-start-1 invisible" aria-hidden="true">
          {SUPPORT_EMAIL}
        </span>
        <TextSwap
          text={copied ? "Copied email" : SUPPORT_EMAIL}
          className="col-start-1 row-start-1"
        />
      </span>
    </button>
  );
}
