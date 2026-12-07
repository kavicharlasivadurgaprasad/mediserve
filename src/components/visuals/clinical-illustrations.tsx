"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { CheckCircle2, FileCheck2, ShieldCheck, Thermometer, Truck } from "lucide-react";

/**
 * Bespoke architectural healthcare hero visual composition.
 * Combines layered clinical vector packaging, subtle floating verification cards,
 * and reduced-motion-safe micro-motion.
 */
export function HeroClinicalScene() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative mx-auto w-full max-w-[540px] select-none">
      {/* Main architectural stone/off-white studio frame */}
      <div className="relative overflow-hidden rounded-[28px] border border-slate-200/90 bg-gradient-to-br from-white via-[#F8FAF9] to-[#ECFDF5] p-6 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.12)] sm:p-8">
        {/* Subtle clinical grid backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        {/* Studio SVG Illustration: Sealed Care Kit + Amber Dropper + Blister Strip */}
        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/90 px-3 py-1 text-xs font-semibold text-emerald-800 shadow-xs backdrop-blur-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              Batch Verified · FEFO Active
            </span>
            <span className="font-mono text-xs font-medium text-slate-500">RX-GATE #2409</span>
          </div>

          <div className="relative flex h-64 items-center justify-center rounded-2xl border border-slate-200/70 bg-white/85 p-4 backdrop-blur-xs sm:h-72">
            <svg
              viewBox="0 0 420 250"
              className="h-full w-full"
              role="img"
              aria-label="Curated clinical care parcel with blister pack, amber syrup bottle, and pharmacy seal"
            >
              <defs>
                <linearGradient id="msBoxGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#F1F5F3" />
                </linearGradient>
                <linearGradient id="msAmberGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#D97706" stopOpacity="0.88" />
                  <stop offset="100%" stopColor="#92400E" stopOpacity="0.96" />
                </linearGradient>
                <linearGradient id="msEmeraldGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#047857" />
                </linearGradient>
              </defs>

              {/* Soft studio surface shadow */}
              <ellipse cx="210" cy="214" rx="160" ry="16" fill="#0F172A" fillOpacity="0.06" />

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
                {/* Emerald medical top band */}
                <path
                  d="M76 62 C76 52 84 44 94 44 H230 C240 44 248 52 248 62 V82 H76 Z"
                  fill="url(#msEmeraldGrad)"
                />
                {/* Cross emblem */}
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
                  fillOpacity="0.9"
                />
                <rect
                  x="126"
                  y="69"
                  width="44"
                  height="4"
                  rx="2"
                  fill="#D1FAE5"
                  fillOpacity="0.85"
                />

                {/* Box label lines */}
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

                {/* Verified pill icon strip on box */}
                <rect
                  x="96"
                  y="142"
                  width="132"
                  height="38"
                  rx="10"
                  fill="#ECFDF5"
                  stroke="#A7F3D0"
                />
                <circle cx="116" cy="161" r="9" fill="#059669" />
                <path
                  d="M112 161 L115 164 L120.5 158"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <rect x="134" y="155" width="74" height="5" rx="2.5" fill="#065F46" />
                <rect
                  x="134"
                  y="164"
                  width="52"
                  height="4"
                  rx="2"
                  fill="#059669"
                  fillOpacity="0.65"
                />
              </g>

              {/* Amber clinical bottle */}
              <g>
                <rect x="274" y="68" width="64" height="132" rx="14" fill="url(#msAmberGrad)" />
                {/* Bottle cap */}
                <rect x="286" y="44" width="40" height="20" rx="5" fill="#0F172A" />
                <rect x="290" y="62" width="32" height="8" fill="#334155" />
                {/* Bottle clinical label */}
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
                <rect x="288" y="122" width="24" height="4" rx="2" fill="#059669" />
                <rect x="288" y="138" width="34" height="22" rx="4" fill="#F1F5F3" />
                <path d="M296 149 H314" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
              </g>

              {/* Foreground blister strip */}
              <g transform="translate(184 148) rotate(-8)">
                <rect
                  x="0"
                  y="0"
                  width="112"
                  height="56"
                  rx="12"
                  fill="#F8FAF9"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                />
                <circle cx="24" cy="19" r="7.5" fill="#D1FAE5" stroke="#059669" strokeWidth="1.2" />
                <circle cx="48" cy="19" r="7.5" fill="#D1FAE5" stroke="#059669" strokeWidth="1.2" />
                <circle cx="72" cy="19" r="7.5" fill="#D1FAE5" stroke="#059669" strokeWidth="1.2" />
                <circle cx="96" cy="19" r="7.5" fill="#D1FAE5" stroke="#059669" strokeWidth="1.2" />
                <circle cx="24" cy="39" r="7.5" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.2" />
                <circle cx="48" cy="39" r="7.5" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.2" />
                <circle cx="72" cy="39" r="7.5" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.2" />
                <circle cx="96" cy="39" r="7.5" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.2" />
              </g>
            </svg>
          </div>

          {/* Bottom live status strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <motion.div
              animate={prefersReduced ? undefined : { y: [0, -3, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-xs"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">Rx Pre-Gate</p>
                <p className="text-[11px] text-slate-500">Approved pre-pay</p>
              </div>
            </motion.div>

            <motion.div
              animate={prefersReduced ? undefined : { y: [0, 3, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-xs"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Thermometer className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">15–25°C Seal</p>
                <p className="text-[11px] text-slate-500">Tamper-evident kit</p>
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
    <div className="relative rounded-3xl border border-emerald-200/70 bg-white p-6 shadow-[0_16px_40px_-16px_rgba(5,150,105,0.14)]">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-sm font-semibold text-slate-900">
              Clinical Rx Review Desk
            </p>
            <p className="text-xs text-slate-500">Private encrypted queue preview</p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          Approved Pre-Pay
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {[
          { label: "Magic-Byte File Scan (PDF / JPG / PNG)", status: "Passed" },
          { label: "Dosage & Expiry Date Verification", status: "Licensed Pharmacist" },
          { label: "Server Pre-Payment Gate Unlocked", status: "Ready for Checkout" },
        ].map((step) => (
          <div
            key={step.label}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#F8FAF9] px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="text-xs font-medium text-slate-800">{step.label}</span>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-medium text-emerald-700">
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
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_16px_40px_-16px_rgba(15,23,42,0.1)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-xs font-medium text-emerald-700">HANDOFF PIN VERIFIED</p>
          <p className="font-display mt-1 text-lg font-semibold text-slate-900">
            Sealed Doorstep Dispatch
          </p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <Truck className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2">
        {["4", "8", "2", "9"].map((digit, index) => (
          <div
            key={index}
            className="flex h-12 items-center justify-center rounded-xl border border-emerald-200 bg-[#ECFDF5] font-mono text-lg font-semibold text-emerald-900 tabular-nums"
          >
            {digit}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Sample 4-digit customer confirmation PIN. Delivery partners view sealed parcel status
        only—never private prescription images.
      </p>
    </div>
  );
}
