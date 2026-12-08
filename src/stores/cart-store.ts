"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import type { CartItem, Medicine } from "@/types";

interface CartState {
  items: CartItem[];
  wishlistIds: string[];
  isDrawerOpen: boolean;
  selectedLocationId: string;
  selectedCategorySlug: string;
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setSelectedLocation: (locationId: string) => void;
  setSelectedCategory: (slug: string) => void;
  toggleWishlist: (medicineId: string) => boolean;
  addItem: (medicine: Medicine, qty?: number) => { added: boolean; reason?: string };
  updateQuantity: (medicineId: string, quantity: number) => void;
  removeItem: (medicineId: string) => void;
  clearCart: () => void;
}

const defaultLocationId = DELIVERY_LOCATIONS[0]?.id ?? "loc-hyd";

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      wishlistIds: [],
      isDrawerOpen: false,
      selectedLocationId: defaultLocationId,
      selectedCategorySlug: "all",
      hasHydrated: false,

      setHasHydrated: (value) => set({ hasHydrated: value }),
      setDrawerOpen: (open) => set({ isDrawerOpen: open }),
      setSelectedLocation: (locationId) => set({ selectedLocationId: locationId }),
      setSelectedCategory: (slug) => set({ selectedCategorySlug: slug }),

      toggleWishlist: (medicineId) => {
        const exists = get().wishlistIds.includes(medicineId);
        set({
          wishlistIds: exists
            ? get().wishlistIds.filter((id) => id !== medicineId)
            : [...get().wishlistIds, medicineId],
        });
        return !exists;
      },

      addItem: (medicine, qty = 1) => {
        if (!medicine.inStock || medicine.availableUnits <= 0) {
          return { added: false, reason: "Out of stock" };
        }

        const current = get().items;
        const existing = current.find((item) => item.medicine.id === medicine.id);
        const nextQty = (existing?.quantity ?? 0) + qty;

        if (nextQty > medicine.availableUnits) {
          return {
            added: false,
            reason: `Only ${medicine.availableUnits} units available in current batch`,
          };
        }

        if (existing) {
          set({
            items: current.map((item) =>
              item.medicine.id === medicine.id ? { ...item, quantity: nextQty } : item
            ),
          });
        } else {
          set({
            items: [...current, { medicine, quantity: qty }],
          });
        }

        return { added: true };
      },

      updateQuantity: (medicineId, quantity) => {
        if (quantity <= 0) {
          set({
            items: get().items.filter((item) => item.medicine.id !== medicineId),
          });
          return;
        }

        set({
          items: get().items.map((item) => {
            if (item.medicine.id !== medicineId) return item;
            const capped = Math.min(quantity, item.medicine.availableUnits);
            return { ...item, quantity: capped };
          }),
        });
      },

      removeItem: (medicineId) => {
        set({
          items: get().items.filter((item) => item.medicine.id !== medicineId),
        });
      },

      clearCart: () => set({ items: [] }),
    }),
    {
      name: "mediserve-demo-cart-v1",
      partialize: (state) => ({
        items: state.items,
        wishlistIds: state.wishlistIds,
        selectedLocationId: state.selectedLocationId,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
