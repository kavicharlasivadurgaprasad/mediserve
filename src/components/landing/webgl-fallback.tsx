"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

export function WebGLFallbackScene({ reason }: { reason?: string }) {
  return (
    <div
      data-testid="webgl-fallback"
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-b from-white via-[#F8FAFC] to-[#F1F5F9]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[420px] w-[420px] rounded-full bg-[#BAE6FD]/45 blur-3xl"
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        {/* Clean Pearl White & Sky Blue Capsule Studio Emblem */}
        <div className="flex h-36 w-36 items-center justify-center rounded-full border border-slate-200/80 bg-white/85 shadow-[0_24px_60px_-15px_rgba(2,132,199,0.18)] backdrop-blur-xl">
          <svg
            viewBox="0 0 96 96"
            className="h-24 w-24 -rotate-12"
            role="img"
            aria-label="MediServe translucent sky-blue and pearl-white capsule"
          >
            <defs>
              <linearGradient id="capSky" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="100%" stopColor="#38BDF8" />
              </linearGradient>
            </defs>
            <rect
              x="30"
              y="14"
              width="36"
              height="36"
              rx="18"
              fill="url(#capSky)"
              stroke="#0284C7"
              strokeWidth="1.5"
            />
            <rect
              x="32"
              y="46"
              width="32"
              height="36"
              rx="16"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <line x1="30" y1="48" x2="66" y2="48" stroke="#0284C7" strokeWidth="2" />
          </svg>
        </div>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/90 px-3.5 py-1 text-xs font-medium text-slate-700 shadow-xs">
          <ShieldCheck className="h-3.5 w-3.5 text-[#0284C7]" />
          <span>{reason ?? "Concept D Clinical Studio Fallback"}</span>
        </div>
      </div>
    </div>
  );
}
