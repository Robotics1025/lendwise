"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * A number that counts up from zero the first time it scrolls into view.
 *
 * `final` is the exact text to end on (money is formatted from its decimal string, never from the
 * animated float). Screen readers and the first paint get `final` straight away; the counting
 * copy is decorative. Reduced motion, or a browser without IntersectionObserver, skips the count.
 */
export function CountUp({ value, final, format, className, duration = 1.1 }: { value: number; final: string; format: (n: number) => string; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const formatRef = useRef(format);
  useEffect(() => {
    formatRef.current = format;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce || value === 0 || typeof IntersectionObserver === "undefined") return;
    let controls: { stop: () => void } | null = null;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        controls = animate(0, value, {
          duration,
          ease: [0.16, 1, 0.3, 1],
          onUpdate: (v) => {
            el.textContent = formatRef.current(v);
          },
          onComplete: () => {
            el.textContent = final;
          },
        });
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      controls?.stop();
      el.textContent = final;
    };
  }, [value, final, reduce, duration]);

  return (
    <span className={className}>
      <span ref={ref} aria-hidden="true" className="tabular-nums">
        {final}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
