"use client";

import * as React from "react";
import type { MedicineForm } from "@/types";

interface MedicinePackVisualProps {
  form: MedicineForm;
  requiresPrescription: boolean;
  imageUrl?: string;
  altText?: string;
  size?: "card" | "detail";
}

/**
 * Clean healthcare packaging artwork with local SVG packaging asset and vector fallback.
 */
export function MedicinePackVisual({
  form,
  requiresPrescription,
  imageUrl,
  altText,
  size = "card",
}: MedicinePackVisualProps) {
  const [imageFailed, setImageFailed] = React.useState(false);
  const accent = requiresPrescription ? "#D97706" : "#2563EB";
  const softFill = requiresPrescription ? "#FEF3C7" : "#DFF4FF";
  const borderAccent = requiresPrescription ? "#F59E0B" : "#7DD3FC";
  const containerHeight = size === "detail" ? "h-64 sm:h-72" : "h-36";
  const showImage = Boolean(imageUrl) && !imageFailed;

  return (
    <div
      className={`relative flex ${containerHeight} w-full items-center justify-center overflow-hidden rounded-xl border border-[#DCE6F2] bg-gradient-to-b from-[#F8FAFC] to-[#EEF4F8] transition-transform duration-300 group-hover:scale-[1.02]`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={altText ?? `${form} healthcare pack`}
          loading="lazy"
          onError={() => setImageFailed(true)}
          className={
            size === "detail"
              ? "h-56 w-auto max-w-[88%] object-contain transition-transform duration-300 group-hover:scale-105"
              : "h-32 w-auto max-w-[88%] object-contain transition-transform duration-300 group-hover:scale-105"
          }
        />
      ) : (
        <svg
          viewBox="0 0 180 110"
          className="h-28 w-44 transition-transform duration-300 group-hover:-translate-y-0.5"
          aria-hidden="true"
        >
          <ellipse cx="90" cy="96" rx="54" ry="7" fill="#0F172A" fillOpacity="0.07" />

          {form === "TABLET" && (
            <g>
              <rect
                x="38"
                y="20"
                width="104"
                height="66"
                rx="12"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <circle
                cx="62"
                cy="40"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
              <circle
                cx="90"
                cy="40"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
              <circle
                cx="118"
                cy="40"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
              <circle
                cx="62"
                cy="66"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
              <circle
                cx="90"
                cy="66"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
              <circle
                cx="118"
                cy="66"
                r="8"
                fill={softFill}
                stroke={borderAccent}
                strokeWidth="1.3"
              />
            </g>
          )}

          {form === "CAPSULE" && (
            <g>
              <rect
                x="64"
                y="16"
                width="52"
                height="74"
                rx="12"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="70" y="10" width="40" height="12" rx="4" fill="#14243D" />
              <rect x="70" y="34" width="40" height="36" rx="6" fill={softFill} />
              <rect x="76" y="42" width="28" height="10" rx="5" fill={accent} />
              <rect
                x="90"
                y="42"
                width="14"
                height="10"
                rx="5"
                fill="#FFFFFF"
                stroke={accent}
                strokeWidth="1"
              />
            </g>
          )}

          {form === "SYRUP" && (
            <g>
              <rect
                x="68"
                y="24"
                width="44"
                height="66"
                rx="10"
                fill="#1E3A8A"
                fillOpacity="0.88"
              />
              <rect x="76" y="12" width="28" height="12" rx="3" fill="#0F172A" />
              <rect x="72" y="38" width="36" height="38" rx="4" fill="#FFFFFF" />
              <rect x="78" y="46" width="24" height="4" rx="2" fill={accent} />
              <rect x="78" y="54" width="18" height="3" rx="1.5" fill="#64748B" />
            </g>
          )}

          {form === "INHALER" && (
            <g>
              <path
                d="M66 22 C66 16 70 14 76 14 H94 C100 14 104 18 104 24 V64 L124 72 C128 74 128 86 122 88 H74 C68 88 66 84 66 78 Z"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="74" y="10" width="22" height="14" rx="4" fill={accent} />
              <rect x="74" y="36" width="22" height="28" rx="4" fill={softFill} />
            </g>
          )}

          {form === "DROPS" && (
            <g>
              <path
                d="M74 36 L90 12 L106 36 V84 C106 88 102 90 98 90 H82 C78 90 74 88 74 84 Z"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="85" y="12" width="10" height="14" rx="3" fill={accent} />
              <rect x="80" y="46" width="20" height="30" rx="4" fill={softFill} />
            </g>
          )}

          {form === "OINTMENT" && (
            <g>
              <path
                d="M56 26 H124 L116 80 H64 Z"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="80" y="80" width="20" height="10" rx="2" fill="#14243D" />
              <rect x="68" y="40" width="44" height="18" rx="4" fill={softFill} />
              <rect x="74" y="46" width="32" height="5" rx="2.5" fill={accent} />
            </g>
          )}

          {form === "DEVICE" && (
            <g>
              <rect
                x="52"
                y="22"
                width="76"
                height="62"
                rx="12"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="64" y="32" width="52" height="26" rx="5" fill={softFill} />
              <path
                d="M70 46 H80 L85 38 L91 52 L96 43 H110"
                stroke={accent}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <circle cx="76" cy="70" r="4" fill="#CBD5E1" />
              <circle cx="90" cy="70" r="4" fill={accent} />
              <circle cx="104" cy="70" r="4" fill="#CBD5E1" />
            </g>
          )}

          {form === "SUPPLEMENT" && (
            <g>
              <rect
                x="58"
                y="18"
                width="64"
                height="72"
                rx="10"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect x="64" y="26" width="52" height="16" rx="4" fill={accent} />
              <rect x="64" y="50" width="52" height="24" rx="4" fill={softFill} />
              <path d="M74 62 H106" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
