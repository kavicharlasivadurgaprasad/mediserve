import type { MedicineForm } from "@/types";

interface MedicinePackVisualProps {
  form: MedicineForm;
  requiresPrescription: boolean;
}

/**
 * Clean, distinct vector studio packaging illustration per medicine dosage form.
 */
export function MedicinePackVisual({ form, requiresPrescription }: MedicinePackVisualProps) {
  const accent = requiresPrescription ? "#D97706" : "#059669";
  const softFill = requiresPrescription ? "#FEF3C7" : "#ECFDF5";
  const borderAccent = requiresPrescription ? "#F59E0B" : "#10B981";

  return (
    <div className="relative flex h-36 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-gradient-to-b from-[#F8FAF9] to-[#F1F5F3] transition-transform duration-300 group-hover:scale-[1.02]">
      <svg
        viewBox="0 0 180 110"
        className="h-28 w-44 transition-transform duration-300 group-hover:-translate-y-0.5"
        aria-hidden="true"
      >
        <ellipse cx="90" cy="96" rx="54" ry="7" fill="#0F172A" fillOpacity="0.06" />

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
            <circle cx="62" cy="40" r="8" fill={softFill} stroke={borderAccent} strokeWidth="1.3" />
            <circle cx="90" cy="40" r="8" fill={softFill} stroke={borderAccent} strokeWidth="1.3" />
            <circle
              cx="118"
              cy="40"
              r="8"
              fill={softFill}
              stroke={borderAccent}
              strokeWidth="1.3"
            />
            <circle cx="62" cy="66" r="8" fill={softFill} stroke={borderAccent} strokeWidth="1.3" />
            <circle cx="90" cy="66" r="8" fill={softFill} stroke={borderAccent} strokeWidth="1.3" />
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
            <rect x="70" y="10" width="40" height="12" rx="4" fill="#0F172A" />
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
            <rect x="68" y="24" width="44" height="66" rx="10" fill="#92400E" fillOpacity="0.88" />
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
              d="M54 34 L122 24 V74 L54 64 Z"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <rect x="42" y="42" width="12" height="14" rx="3" fill="#0F172A" />
            <rect
              x="122"
              y="24"
              width="10"
              height="50"
              rx="2"
              fill={softFill}
              stroke={borderAccent}
              strokeWidth="1.2"
            />
            <rect x="72" y="42" width="38" height="14" rx="4" fill={softFill} />
          </g>
        )}

        {form === "DEVICE" && (
          <g>
            <rect
              x="52"
              y="20"
              width="76"
              height="66"
              rx="12"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <rect x="64" y="30" width="52" height="30" rx="6" fill="#0F172A" />
            <path
              d="M72 48 L82 48 L87 38 L93 54 L98 44 L108 44"
              stroke="#10B981"
              strokeWidth="2.2"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="90" cy="73" r="5.5" fill={accent} />
          </g>
        )}

        {form === "SUPPLEMENT" && (
          <g>
            <rect
              x="56"
              y="18"
              width="68"
              height="72"
              rx="10"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <rect x="56" y="18" width="68" height="18" rx="8" fill={softFill} />
            <path
              d="M90 46 V68 M79 57 H101"
              stroke={accent}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
