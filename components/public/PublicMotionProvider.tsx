"use client";

import React from "react";
import { MotionConfig } from "motion/react";

/**
 * Wraps public routes so all motion primitives automatically respect the user's
 * system reduced-motion preference without duplicate boilerplate.
 */
export function PublicMotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
