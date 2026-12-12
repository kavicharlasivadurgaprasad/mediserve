"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { designTokens } from "@/lib/tokens";

export function AuthShell({
  modeLabel,
  title,
  subtitle,
  highlights,
  children,
}: {
  modeLabel: string;
  title: string;
  subtitle: string;
  highlights?: string[];
  children: React.ReactNode;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative grid min-h-screen grid-cols-1 bg-[#080D19] text-[#F8FAFC] lg:grid-cols-12">
      {/* Left Split Showcase: Midnight Navy & Sapphire Healthcare Identity */}
      <aside className="relative flex flex-col justify-between overflow-hidden border-b border-[#7DD3FC]/15 bg-gradient-to-br from-[#080D19] via-[#14243D] to-[#080D19] p-6 sm:p-10 lg:col-span-5 lg:border-r lg:border-b-0 lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 h-80 w-80 rounded-full bg-[#2563EB]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-72 w-72 rounded-full bg-[#7DD3FC]/12 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-xl px-1 text-sm font-semibold text-[#7DD3FC] transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7DD3FC]/25 bg-[#2563EB]/15 px-3 py-1 text-[11px] font-semibold text-[#7DD3FC]">
            <ShieldCheck className="h-3.5 w-3.5" />
            {modeLabel}
          </span>
        </div>

        {/* Lightweight Animated Sapphire Healthcare Illustration (No WebGL) */}
        <div className="relative z-10 my-10 flex flex-col items-start">
          <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
            <motion.div
              animate={prefersReduced ? undefined : { rotate: 360 }}
              transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
              className="absolute inset-0 rounded-full border border-dashed border-[#7DD3FC]/35"
            />
            <motion.div
              animate={
                prefersReduced ? undefined : { scale: [1, 1.06, 1], opacity: [0.45, 0.7, 0.45] }
              }
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="absolute inset-2 rounded-full bg-[#2563EB]/25 blur-md"
            />
            <motion.div
              animate={prefersReduced ? undefined : { y: [0, -5, 0] }}
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
              className="relative flex h-20 w-20 items-center justify-center rounded-3xl border border-[#7DD3FC]/35 bg-[#14243D]/90 shadow-[0_18px_44px_rgba(37,99,235,0.35)]"
            >
              <svg viewBox="0 0 48 48" className="h-11 w-11" fill="none" aria-hidden="true">
                <rect
                  x="15"
                  y="7"
                  width="18"
                  height="17"
                  rx="9"
                  fill="#2563EB"
                  fillOpacity="0.88"
                  stroke="#7DD3FC"
                  strokeWidth="1.6"
                />
                <rect
                  x="15"
                  y="24"
                  width="18"
                  height="17"
                  rx="9"
                  fill="#0B1528"
                  stroke="#CBD5E1"
                  strokeWidth="1.4"
                />
                <line x1="14" y1="24" x2="34" y2="24" stroke="#7DD3FC" strokeWidth="2" />
                <path
                  d="M24 12.5v6M21 15.5h6"
                  stroke="#F8FAFC"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </motion.div>
          </div>

          <h1 className="font-display text-3xl leading-tight font-bold text-[#F8FAFC] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">{subtitle}</p>

          <ul className="mt-8 grid w-full max-w-md grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            {(
              highlights ?? [
                "Everyday Medicine Catalogue",
                "Pharmacist Rx Verification",
                "Real-Time Order Tracking",
                "Private Prescription Storage",
              ]
            ).map((item) => (
              <li
                key={item}
                className="flex min-w-0 items-start gap-2 rounded-xl border border-[#7DD3FC]/15 bg-[#080D19]/55 px-3 py-2.5 text-[#E2E8F0]"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-[#7DD3FC]/15 pt-5 text-xs text-slate-400">
          <span>MediServe — Healthcare at Your Doorstep</span>
          <span className="font-mono text-[11px] text-[#7DD3FC]/80">Encrypted Session</span>
        </div>
      </aside>

      {/* Right Frosted-Glass Form Panel */}
      <main className="relative flex items-center justify-center bg-gradient-to-b from-[#0A1324] via-[#080D19] to-[#0B1528] p-6 sm:p-10 lg:col-span-7 lg:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 left-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2563EB]/12 blur-3xl"
        />

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.38, ease: designTokens.motion.easeOut }}
          className="relative z-10 w-full max-w-md rounded-3xl border border-[#7DD3FC]/20 bg-[#14243D]/70 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.55)] backdrop-blur-2xl sm:p-8"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
