"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { CheckCircle2, FileCheck2, ShieldCheck, Thermometer, Truck } from "lucide-react";

/**
 * Sapphire Healthcare Storefront Hero Illustration.
 * Renders a layered pharmacy care parcel, sapphire bottle, and blister pack with gentle reduced-motion-safe floating cards.
 */
export function HeroClinicalScene() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative mx-auto w-full max-w-[540px] select-none">
      <div className="relative overflow-hidden rounded-[28px] border border-[#DCE6F2] bg-gradient-to-br from-white via-[#F8FAFC] to-[#DFF4FF]/80 p-6 shadow-[0_24px_60px_-20px_rgba(20,36,61,0.16)] sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#14243D] shadow-xs backdrop-blur-xs">
              <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
              Pharmacist Care Ready
            </span>
            <span className="font-mono text-xs font-medium text-slate-500">MEDISERVE CARE</span>
          </div>

          <div className="relative flex h-64 items-center justify-center rounded-2xl border border-[#DCE6F2] bg-white/90 p-4 backdrop-blur-xs sm:h-72">
            <svg
              viewBox="0 0 420 250"
              className="h-full w-full"
              role="img"
              aria-label="Curated medicine delivery parcel with sapphire clinical bottle and tablet strip"
            >
              <defs>
                <linearGradient id="msBoxGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#EEF4F8" />
                </linearGradient>
                <linearGradient id="msBottleGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563EB" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#14243D" stopOpacity="0.98" />
                </linearGradient>
                <linearGradient id="msSapphireBand" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="100%" stopColor="#14243D" />
                </linearGradient>
              </defs>

              <ellipse cx="210" cy="214" rx="160" ry="16" fill="#080D19" fillOpacity="0.07" />

              {/* Primary clinical care box */}
              <g>
                <rect
                  x="76"
                  y="44"
                  width="172"
                  height="156"
                  rx="18"
                  fill="url(#msBoxGrad)"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                />
                <path
                  d="M76 62 C76 52 84 44 94 44 H230 C240 44 248 52 248 62 V82 H76 Z"
                  fill="url(#msSapphireBand)"
                />
                <rect
                  x="100"
                  y="55"
                  width="16"
                  height="16"
                  rx="4"
                  fill="#FFFFFF"
                  fillOpacity="0.22"
                />
                <path
                  d="M108 58 V68 M103 63 H113"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <rect
                  x="126"
                  y="59"
                  width="76"
                  height="6"
                  rx="3"
                  fill="#FFFFFF"
                  fillOpacity="0.92"
                />
                <rect
                  x="126"
                  y="69"
                  width="44"
                  height="4"
                  rx="2"
                  fill="#7DD3FC"
                  fillOpacity="0.9"
                />

                <rect
                  x="96"
                  y="102"
                  width="108"
                  height="9"
                  rx="4.5"
                  fill="#0F172A"
                  fillOpacity="0.85"
                />
                <rect
                  x="96"
                  y="118"
                  width="78"
                  height="6"
                  rx="3"
                  fill="#64748B"
                  fillOpacity="0.55"
                />

                <rect
                  x="96"
                  y="142"
                  width="132"
                  height="38"
                  rx="10"
                  fill="#DFF4FF"
                  stroke="#7DD3FC"
                />
                <circle cx="116" cy="161" r="9" fill="#2563EB" />
                <path
                  d="M112 161 L115 164 L120.5 158"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <rect x="134" y="155" width="74" height="5" rx="2.5" fill="#14243D" />
                <rect
                  x="134"
                  y="164"
                  width="52"
                  height="4"
                  rx="2"
                  fill="#2563EB"
                  fillOpacity="0.7"
                />
              </g>

              {/* Sapphire bottle */}
              <g>
                <rect x="274" y="68" width="64" height="132" rx="14" fill="url(#msBottleGrad)" />
                <rect x="286" y="44" width="40" height="20" rx="5" fill="#0F172A" />
                <rect x="290" y="62" width="32" height="8" fill="#334155" />
                <rect
                  x="280"
                  y="98"
                  width="52"
                  height="74"
                  rx="6"
                  fill="#FFFFFF"
                  fillOpacity="0.96"
                />
                <rect x="288" y="110" width="36" height="6" rx="3" fill="#0F172A" />
                <rect x="288" y="122" width="24" height="4" rx="2" fill="#2563EB" />
                <rect x="288" y="138" width="34" height="22" rx="4" fill="#EEF4F8" />
                <path d="M296 149 H314" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
              </g>

              {/* Foreground tablet blister */}
              <g transform="translate(184 148) rotate(-8)">
                <rect
                  x="0"
                  y="0"
                  width="112"
                  height="56"
                  rx="12"
                  fill="#F8FAFC"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                />
                <circle cx="24" cy="19" r="7.5" fill="#DFF4FF" stroke="#2563EB" strokeWidth="1.2" />
                <circle cx="48" cy="19" r="7.5" fill="#DFF4FF" stroke="#2563EB" strokeWidth="1.2" />
                <circle cx="72" cy="19" r="7.5" fill="#DFF4FF" stroke="#2563EB" strokeWidth="1.2" />
                <circle cx="96" cy="19" r="7.5" fill="#DFF4FF" stroke="#2563EB" strokeWidth="1.2" />
                <circle cx="24" cy="39" r="7.5" fill="#EEF4F8" stroke="#7DD3FC" strokeWidth="1.2" />
                <circle cx="48" cy="39" r="7.5" fill="#EEF4F8" stroke="#7DD3FC" strokeWidth="1.2" />
                <circle cx="72" cy="39" r="7.5" fill="#EEF4F8" stroke="#7DD3FC" strokeWidth="1.2" />
                <circle cx="96" cy="39" r="7.5" fill="#EEF4F8" stroke="#7DD3FC" strokeWidth="1.2" />
              </g>
            </svg>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <motion.div
              animate={prefersReduced ? undefined : { y: [0, -3, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="flex items-center gap-3 rounded-2xl border border-[#DCE6F2] bg-white/95 px-4 py-3 shadow-xs"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DFF4FF] text-[#2563EB]">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A]">Prescription Review</p>
                <p className="text-[11px] text-slate-500">Checked before payment</p>
              </div>
            </motion.div>

            <motion.div
              animate={prefersReduced ? undefined : { y: [0, 3, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
              className="flex items-center gap-3 rounded-2xl border border-[#DCE6F2] bg-white/95 px-4 py-3 shadow-xs"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4F8] text-[#14243D]">
                <Thermometer className="h-5 w-5 text-[#2563EB]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A]">Carefully Sealed</p>
                <p className="text-[11px] text-slate-500">Tamper-evident packs</p>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RxWorkflowIllustration() {
  return (
    <div className="relative rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-[0_18px_45px_-16px_rgba(37,99,235,0.16)]">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-sm font-semibold text-[#0F172A]">
              Pharmacist Verification Desk
            </p>
            <p className="text-xs text-slate-500">Private prescription review</p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          Verified Care
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {[
          { label: "Private Document Upload (PDF / JPG / PNG)", status: "Step 1" },
          { label: "Licensed Pharmacist Dosage & Validity Check", status: "Step 2" },
          { label: "Checkout Unlocked After Approval", status: "Step 3" },
        ].map((step) => (
          <div
            key={step.label}
            className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE6F2]/70 bg-[#F8FAFC] px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span className="text-xs font-medium text-[#0F172A]">{step.label}</span>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-medium text-[#2563EB]">
              {step.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeliveryCourierIllustration() {
  return (
    <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-[0_18px_45px_-16px_rgba(20,36,61,0.12)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-xs font-medium text-[#2563EB]">DELIVERY CONFIRMATION</p>
          <p className="font-display mt-1 text-lg font-semibold text-[#0F172A]">
            PIN-Verified Doorstep Handoff
          </p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
          <Truck className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2">
        {["4", "8", "2", "9"].map((digit, index) => (
          <div
            key={index}
            className="flex h-12 items-center justify-center rounded-xl border border-[#7DD3FC]/60 bg-[#EEF4F8] font-mono text-lg font-semibold text-[#14243D] tabular-nums"
          >
            {digit}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Sample 4-digit doorstep confirmation code. Delivery partners see handling notes only, never
        private prescription documents.
      </p>
    </div>
  );
}
