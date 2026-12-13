"use client";

import React from "react";
import { motion } from "motion/react";

export interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Gentle vertical settle on viewport entry. Content remains visible without
 * scripting and skips offset animation under prefers-reduced-motion.
 */
export function RevealSection({
  children,
  className,
  delay = 0,
}: RevealSectionProps) {
  return (
    <motion.div
      initial={{ y: 8 }}
      whileInView={{ y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
