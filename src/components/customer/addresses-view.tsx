"use client";

import * as React from "react";
import { Check, Info, MapPin } from "lucide-react";
import { toast } from "sonner";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { useCartStore } from "@/stores/cart-store";

export function AddressesView() {
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const setSelectedLocation = useCartStore((s) => s.setSelectedLocation);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border border-[#7DD3FC]/55 bg-white p-4 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
        <p className="leading-relaxed">
          Select a regional service hub for storefront delivery estimates. Custom street addresses
          save to your account once sign-in and database persistence are enabled.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {DELIVERY_LOCATIONS.map((loc) => {
          const active = loc.id === selectedLocationId;
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => {
                setSelectedLocation(loc.id);
                toast.success(`Active delivery hub switched to ${loc.city}`);
              }}
              className={`flex cursor-pointer items-start justify-between rounded-2xl border p-5 text-left transition-all ${
                active
                  ? "border-[#2563EB] bg-[#DFF4FF]/65 shadow-xs"
                  : "border-[#DCE6F2] bg-white hover:border-[#7DD3FC]"
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4F8] text-[#2563EB]">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display text-base font-bold text-[#0F172A]">
                    {loc.city} · {loc.pincode}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{loc.hubLabel}</p>
                  <p className="mt-1 font-mono text-[11px] font-semibold text-[#2563EB]">
                    Est. {loc.etaLabel}
                  </p>
                </div>
              </div>
              {active && (
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white">
                  <Check className="h-4 w-4" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
