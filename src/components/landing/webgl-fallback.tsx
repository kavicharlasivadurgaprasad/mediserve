"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

export function WebGLFallbackScene({ reason }: { reason?: string }) {
  return (
    <div
      data-testid="webgl-fallback"
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-b from-[#080D19] via-[#14243D] to-[#080D19]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[420px] w-[420px] rounded-full bg-[#2563EB]/20 blur-3xl"
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        <div className="flex h-36 w-36 items-center justify-center rounded-full border border-[#7DD3FC]/25 bg-[#14243D]/70 shadow-[0_24px_60px_rgba(37,99,235,0.28)] backdrop-blur-xl">
          <svg
            viewBox="0 0 96 96"
            className="h-24 w-24 -rotate-12"
            role="img"
            aria-label="MediServe Sapphire Crystal and Titanium capsule emblem"
          >
            <defs>
              <linearGradient id="sapphireCrystal" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.9" />
              </linearGradient>
              <linearGradient id="titaniumMetal" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#0F172A" />
                <stop offset="50%" stopColor="#1E3A5F" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
            </defs>
            <rect
              x="30"
              y="14"
              width="36"
              height="36"
              rx="18"
              fill="url(#sapphireCrystal)"
              stroke="#7DD3FC"
              strokeWidth="1.5"
            />
            <rect
              x="32"
              y="46"
              width="32"
              height="36"
              rx="16"
              fill="url(#titaniumMetal)"
              stroke="#E2E8F0"
              strokeWidth="1.2"
            />
            <line x1="30" y1="48" x2="66" y2="48" stroke="#7DD3FC" strokeWidth="2.5" />
          </svg>
        </div>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#14243D]/80 px-3.5 py-1 text-xs font-medium text-[#E2E8F0]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#7DD3FC]" />
          <span>{reason ?? "Sapphire Crystal Safe View"}</span>
        </div>
      </div>
    </div>
  );
}
