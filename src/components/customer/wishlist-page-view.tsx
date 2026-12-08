"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { MedicineCard } from "@/components/catalogue/medicine-card";
import { Button } from "@/components/ui/button";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

export function WishlistPageView({ allMedicines }: { allMedicines: Medicine[] }) {
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const hasHydrated = useCartStore((s) => s.hasHydrated);

  const saved = React.useMemo(
    () => (hasHydrated ? allMedicines.filter((m) => wishlistIds.includes(m.id)) : []),
    [allMedicines, wishlistIds, hasHydrated]
  );

  if (hasHydrated && saved.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
          <Heart className="h-7 w-7" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
          No saved medicines yet
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          Tap the heart icon on any medicine card to keep monthly refills handy here.
        </p>
        <Button asChild className="mt-6">
          <Link href="/medicines">Browse Medicines</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {saved.map((med) => (
        <MedicineCard key={med.id} medicine={med} />
      ))}
    </div>
  );
}
