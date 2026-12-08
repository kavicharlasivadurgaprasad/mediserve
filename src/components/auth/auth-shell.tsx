"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import { designTokens } from "@/lib/tokens";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative grid min-h-screen grid-cols-1 bg-[#031410] text-white lg:grid-cols-12">
      {/* Left Cinematic Split Stage */}
      <aside className="relative flex flex-col justify-between overflow-hidden border-b border-emerald-300/10 bg-gradient-to-br from-[#031410] via-[#06271F] to-[#02100C] p-6 sm:p-10 lg:col-span-5 lg:border-r lg:border-b-0 lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-72 w-72 rounded-full bg-teal-400/10 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-xl text-sm font-medium text-emerald-200 transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:outline-none"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to 3D Showcase</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
            <Sparkles className="h-3 w-3" />
            Preview Auth
          </span>
        </div>

        {/* Animated Lightweight Clinical Visual */}
        <div className="relative z-10 my-10 flex flex-col items-start">
          <motion.div
            animate={prefersReduced ? undefined : { y: [0, -6, 0] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
            className="mb-8 flex h-20 w-20 items-center justify-center rounded-3xl border border-emerald-300/25 bg-[#072B22]/90 shadow-[0_20px_50px_rgba(16,185,129,0.2)]"
          >
            <svg viewBox="0 0 48 48" className="h-11 w-11" fill="none" aria-hidden="true">
              <rect x="17" y="8" width="14" height="6" rx="2" fill="#CBD5E1" />
              <rect
                x="13"
                y="14"
                width="22"
                height="26"
                rx="6"
                fill="#065F46"
                stroke="#6EE7B7"
                strokeWidth="2"
              />
              <path
                d="M24 22v10M19 27h10"
                stroke="#A7F3D0"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </motion.div>

          <h1 className="font-display text-3xl leading-tight font-bold text-white sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">{subtitle}</p>

          <div className="mt-8 grid w-full max-w-md grid-cols-2 gap-2.5 text-xs">
            {[
              "Customer Storefront",
              "Pharmacist Rx Gate",
              "Admin Inventory",
              "Delivery PIN Handoff",
            ].map((role) => (
              <div
                key={role}
                className="flex items-center gap-2 rounded-xl border border-emerald-300/15 bg-white/5 px-3 py-2.5 text-emerald-100/90"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>{role}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          MediServe — Healthcare at Your Doorstep. Synthetic academic prototype.
        </p>
      </aside>

      {/* Right Glass Form Panel */}
      <main className="relative flex items-center justify-center bg-gradient-to-b from-[#041A14] to-[#031410] p-6 sm:p-10 lg:col-span-7 lg:p-14">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: designTokens.motion.easeOut }}
          className="w-full max-w-md rounded-3xl border border-emerald-300/20 bg-[#06221B]/75 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.5)] backdrop-blur-2xl sm:p-8"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
