"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/**
 * Console-wide animation settings. `reducedMotion="user"` turns transform and layout animations
 * off for people who ask their device for reduced motion (opacity changes still happen).
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.9 }}>
      {children}
    </MotionConfig>
  );
}
