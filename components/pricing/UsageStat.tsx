"use client";

import React, { useEffect, useState } from "react";
import { ScoreRing, SpinningCounter } from "@/components/public/transitions";

export interface UsageStatProps {
  label: string;
  used: number;
  limit: number;
}

/**
 * Quiet usage readout: precision ring gauge + 3D drum counter (`26-spinning-counter`)
 * that rolls up from zero once on mount. The ring turns accent only when the quota is full.
 */
export function UsageStat({ label, used, limit }: UsageStatProps) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(used));
    return () => cancelAnimationFrame(id);
  }, [used]);

  return (
    <div className="flex items-center gap-3">
      <ScoreRing score={shown} max={limit} size={32} strokeWidth={3} accentOnMax />
      <div className="min-w-0">
        <div className="flex items-baseline gap-1 text-[20px] font-semibold tracking-[-0.02em] leading-none text-[var(--ink-primary)] tabular-nums">
          <SpinningCounter value={shown} />
          <span className="text-[13px] font-normal tracking-normal text-[var(--ink-muted)]">
            / {limit.toLocaleString("en-US")}
          </span>
        </div>
        <p className="mt-1 text-[12px] text-[var(--ink-muted)]">{label}</p>
      </div>
    </div>
  );
}
