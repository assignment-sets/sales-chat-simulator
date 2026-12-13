"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface HeroStaggerIntroProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Staggered blurred entrance wrapper (`18-texts-reveal`).
 * Defaults to visible under `prefers-reduced-motion: reduce`.
 */
export function HeroStaggerIntro({ children, className }: HeroStaggerIntroProps) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setShown(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className={cn("t-stagger", shown && "is-shown", className)}>
      {children}
    </div>
  );
}
