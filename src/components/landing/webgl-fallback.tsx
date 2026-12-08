"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

export function WebGLFallbackScene({ reason }: { reason?: string }) {
  return (
    <div
      data-testid="webgl-fallback"
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#031410] via-[#05231B] to-[#020E0B]"
    >
      {/* Subtle architectural radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[460px] w-[460px] rounded-full bg-emerald-500/15 blur-3xl"
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        <div className="flex h-28 w-28 items-center justify-center rounded-3xl border border-emerald-300/25 bg-[#06261E]/80 shadow-[0_24px_60px_rgba(16,185,129,0.2)] backdrop-blur-xl">
          <svg
            viewBox="0 0 80 80"
            className="h-16 w-16"
            role="img"
            aria-label="MediServe clinical bottle emblem"
          >
            <rect x="26" y="14" width="28" height="10" rx="3" fill="#CBD5E1" />
            <rect
              x="20"
              y="24"
              width="40"
              height="44"
              rx="10"
              fill="#064E3B"
              stroke="#6EE7B7"
              strokeWidth="2"
            />
            <path d="M40 38v16M32 46h16" stroke="#A7F3D0" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-[#06261E]/80 px-3.5 py-1 text-xs font-medium text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>{reason ?? "Adaptive Clinical Fallback View"}</span>
        </div>
      </div>
    </div>
  );
}
