"use client";

import * as React from "react";
import { motion, useInView, useReducedMotion, MotionConfig } from "motion/react";
import { designTokens } from "@/lib/tokens";
import { cn } from "@/lib/utils";

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * Calm reveal animation respecting prefers-reduced-motion.
 * Above-the-fold mount animations keep opacity at 1 on initial SSR paint
 * so mobile and desktop hero content is immediately visible without flicker.
 */
export function BlurFade({
  children,
  className,
  delay = 0,
  yOffset = 10,
  trigger = "inView",
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
  trigger?: "mount" | "inView";
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  if (trigger === "mount") {
    return (
      <motion.div
        initial={{ opacity: 1, y: Math.min(yOffset, 8) }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay, ease: designTokens.motion.easeOut }}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.01, margin: "120px 0px" }}
      transition={{ duration: 0.36, delay, ease: designTokens.motion.easeOut }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * React Bits-inspired SplitText: accessible staggered word reveal preserving spaces.
 */
export function SplitText({
  text,
  className,
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const prefersReduced = useReducedMotion();
  const words = text.split(" ");

  if (prefersReduced) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={cn("inline", className)}>
      {words.map((word, idx) => (
        <React.Fragment key={`${word}-${idx}`}>
          <motion.span
            initial={{ opacity: 1, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.28,
              delay: delay + idx * 0.035,
              ease: designTokens.motion.easeOut,
            }}
            className="inline-block"
          >
            {word}
          </motion.span>
          {idx < words.length - 1 ? " " : null}
        </React.Fragment>
      ))}
    </span>
  );
}

/**
 * Magic UI-inspired NumberTicker / CountUp: smooth tabular-nums metric animation.
 */
export function NumberTicker({
  value,
  suffix = "",
  prefix = "",
  className,
}: {
  value: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = React.useState<number>(value);

  React.useEffect(() => {
    if (!isInView || prefersReduced) return;

    const durationMs = 650;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(eased * value));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [isInView, value, prefersReduced]);

  const shownValue = prefersReduced ? value : displayValue;

  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {prefix}
      {shownValue.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

/**
 * Aceternity UI-inspired subtle clinical Spotlight (mint ambient radial only, no dark neon).
 */
export function ClinicalSpotlight({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-radial from-emerald-100/65 via-emerald-50/30 to-transparent blur-3xl",
        className
      )}
    />
  );
}
