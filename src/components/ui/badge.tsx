import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight transition-colors",
  {
    variants: {
      variant: {
        sapphire: "border-[#7DD3FC]/60 bg-[#DFF4FF]/80 text-[#14243D]",
        emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
        rx: "border-amber-200 bg-amber-50 text-amber-900",
        otc: "border-sky-200 bg-sky-50 text-sky-800",
        neutral: "border-slate-200 bg-[#EEF4F8] text-slate-700",
        danger: "border-red-200 bg-red-50 text-red-800",
      },
    },
    defaultVariants: {
      variant: "sapphire",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
