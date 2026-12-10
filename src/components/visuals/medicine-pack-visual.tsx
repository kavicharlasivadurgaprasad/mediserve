"use client";

import * as React from "react";
import Image from "next/image";
import { useReducedMotion } from "motion/react";
import { Package } from "lucide-react";
import { getCategoryTheme } from "@/lib/category-theme";
import { cn } from "@/lib/utils";
import type { MedicineForm } from "@/types";

interface MedicinePackVisualProps {
  form?: MedicineForm;
  requiresPrescription?: boolean;
  categorySlug?: string;
  imageUrl?: string | null;
  altText?: string;
  variant?: "card" | "detail" | "thumb";
  priority?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<MedicinePackVisualProps["variant"]>, string> = {
  card: "h-48 sm:h-52 w-full rounded-2xl",
  detail: "aspect-square w-full rounded-3xl",
  thumb: "h-16 w-16 rounded-xl shrink-0",
};

export function MedicinePackVisual({
  categorySlug,
  imageUrl,
  altText,
  variant = "card",
  priority = false,
  className,
}: MedicinePackVisualProps) {
  const prefersReduced = useReducedMotion();
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const theme = getCategoryTheme(categorySlug);
  const src = imageUrl && imageUrl.length > 0 ? imageUrl : theme.imageUrl;
  const failed = failedSrc === src;

  const sizes =
    variant === "thumb"
      ? "64px"
      : variant === "detail"
        ? "(max-width: 1024px) 100vw, 480px"
        : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw";

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-gradient-to-br",
        theme.gradientBg,
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {/* Subtle studio light highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75"
        style={{
          background:
            "radial-gradient(circle at 50% 34%, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 68%)",
        }}
      />

      {!failed ? (
        <Image
          src={src}
          alt={altText ?? "MediServe healthcare product packaging"}
          fill
          sizes={sizes}
          priority={priority}
          loading={priority ? undefined : "lazy"}
          onError={() => setFailedSrc(src)}
          className={cn(
            "object-cover object-center",
            !prefersReduced &&
              variant !== "thumb" &&
              "transition-transform duration-500 ease-out group-hover:scale-[1.06]"
          )}
        />
      ) : (
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center">
          <Package className={cn("h-7 w-7", theme.accentText)} />
          {variant !== "thumb" && (
            <span className="text-[11px] font-medium text-slate-600">
              {altText ?? "Synthetic MediServe Package"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
