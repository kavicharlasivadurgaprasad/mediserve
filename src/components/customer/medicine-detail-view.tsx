"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Check, Heart, Minus, Plus, ShieldAlert, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { MedicineCard } from "@/components/catalogue/medicine-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import { cn, formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

export function MedicineDetailView({
  medicine,
  related,
}: {
  medicine: Medicine;
  related: Medicine[];
}) {
  const items = useCartStore((s) => s.items);
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const pendingIds = useCartStore((s) => s.pendingIds);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const toggleWishlist = useCartStore((s) => s.toggleWishlist);

  const gallery = React.useMemo(() => {
    if (medicine.images && medicine.images.length > 0) {
      return medicine.images;
    }
    return [
      {
        url: medicine.imageUrl ?? `/images/medicines/${medicine.slug}.webp`,
        altText: `${medicine.name} studio packaging`,
        isPrimary: true,
      },
    ];
  }, [medicine]);

  const [selectedIdx, setSelectedIdx] = React.useState(0);
  const activeMedia = gallery[selectedIdx] ?? gallery[0]!;

  const isPending = Boolean(pendingIds[medicine.id]);
  const cartEntry = hasHydrated ? items.find((i) => i.medicine.id === medicine.id) : undefined;
  const isWishlisted = hasHydrated ? wishlistIds.includes(medicine.id) : false;

  return (
    <div className="space-y-12">
      <Link
        href="/medicines"
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Medicine Catalogue
      </Link>

      <div className="grid grid-cols-1 gap-8 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-3xl border border-[#DCE6F2] bg-[#EEF4F8]/50 p-3 sm:p-4">
            <MedicinePackVisual
              form={medicine.form}
              requiresPrescription={medicine.requiresPrescription}
              categorySlug={medicine.categorySlug}
              imageUrl={activeMedia.url}
              altText={activeMedia.altText}
              variant="detail"
              priority
            />
          </div>

          {gallery.length > 1 && (
            <div className="flex items-center gap-3">
              {gallery.map((img, idx) => {
                const selected = idx === selectedIdx;
                return (
                  <button
                    key={img.url}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    aria-label={`View image ${idx + 1} for ${medicine.name}`}
                    className={cn(
                      "relative h-16 w-16 cursor-pointer overflow-hidden rounded-xl border bg-[#EEF4F8] transition-all focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none",
                      selected
                        ? "border-[#2563EB] ring-2 ring-[#2563EB]/25"
                        : "border-[#DCE6F2] opacity-80 hover:opacity-100"
                    )}
                  >
                    <Image
                      src={img.url}
                      alt={img.altText}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {medicine.requiresPrescription ? (
                <Badge variant="rx">
                  <ShieldAlert className="h-3 w-3" />
                  Rx Required
                </Badge>
              ) : (
                <Badge variant="otc">OTC Safe</Badge>
              )}
              <Badge variant="sapphire">{medicine.categoryName}</Badge>
              {medicine.inStock && medicine.availableUnits > 0 ? (
                <Badge variant="otc">In Stock</Badge>
              ) : (
                <Badge variant="rx">Out of Stock</Badge>
              )}
              <span className="font-mono text-xs text-slate-500">
                {medicine.nearestExpiryLabel}
              </span>
            </div>

            <h2 className="font-display mt-4 text-2xl font-bold text-[#0F172A] sm:text-3xl">
              {medicine.name}
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-600">
              {medicine.genericName} · {medicine.strength} · {medicine.packSize}
            </p>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {medicine.shortDescription}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Manufacturer</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">{medicine.manufacturer}</p>
              </div>
              <div>
                <p className="text-slate-500">Dosage Form</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">{medicine.form}</p>
              </div>
              <div>
                <p className="text-slate-500">Available Stock (Synthetic)</p>
                <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                  {medicine.inStock && medicine.availableUnits > 0
                    ? `${medicine.availableUnits} units`
                    : "Out of stock"}
                </p>
              </div>
              {medicine.storageInstructions && (
                <div className="col-span-2 border-t border-slate-200/70 pt-3 sm:col-span-3">
                  <p className="text-slate-500">Storage Guidance</p>
                  <p className="mt-0.5 font-medium text-[#0F172A]">
                    {medicine.storageInstructions}
                  </p>
                </div>
              )}
            </div>

            {medicine.requiresPrescription && (
              <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/85 p-3.5 text-xs text-amber-950">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  Prescription verification by a licensed pharmacist is required before completing
                  payment for this medicine.
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">
            <div>
              <span className="font-display text-2xl font-bold text-[#0F172A] tabular-nums">
                {formatPaiseToINR(medicine.pricePaise)}
              </span>
              <p className="text-xs text-slate-500">Pack price ({medicine.packSize})</p>
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  const res = await toggleWishlist(medicine.id, medicine);
                  if (res.ok) {
                    toast(res.saved ? "Saved to wishlist" : "Removed from wishlist");
                  } else {
                    toast.error("Wishlist update failed", { description: res.reason });
                  }
                }}
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? "fill-rose-500 text-rose-500" : ""}`} />
                <span>{isWishlisted ? "Saved" : "Save"}</span>
              </Button>

              {cartEntry ? (
                <div className="flex h-11 items-center gap-2 rounded-xl border border-[#7DD3FC] bg-[#EEF4F8] px-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={isPending}
                    onClick={async () => {
                      const res = await updateQuantity(medicine.id, cartEntry.quantity - 1);
                      if (!res.ok && res.reason) {
                        toast.error("Cannot update quantity", { description: res.reason });
                      }
                    }}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-xs font-semibold text-[#14243D] tabular-nums">
                    <Check className="mr-1 inline h-3.5 w-3.5 text-[#2563EB]" />
                    {cartEntry.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={async () => {
                      const res = await updateQuantity(medicine.id, cartEntry.quantity + 1);
                      if (!res.ok && res.reason) {
                        toast.error("Cannot update quantity", { description: res.reason });
                      }
                    }}
                    disabled={isPending || cartEntry.quantity >= medicine.availableUnits}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  disabled={!medicine.inStock || medicine.availableUnits <= 0}
                  onClick={async () => {
                    const res = await addItem(medicine, 1);
                    if (res.added) {
                      toast.success(`Added ${medicine.name} to cart`);
                    } else {
                      toast.error("Cannot add item", { description: res.reason });
                    }
                  }}
                >
                  <ShoppingBag className="h-4 w-4" />
                  {medicine.inStock && medicine.availableUnits > 0 ? "Add to Cart" : "Out of Stock"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section>
          <h3 className="font-display text-xl font-bold text-[#0F172A]">
            Related Healthcare Items
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((m, idx) => (
              <MedicineCard key={m.id} medicine={m} index={idx} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
