"use client";

import { create } from "zustand";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { computeCartTotals, type ComputedCartTotals } from "@/lib/domain/pricing";
import type { CartItemView, CartSnapshot, Medicine, WishlistItemView } from "@/types";

const EMPTY_TOTALS: ComputedCartTotals = {
  itemCount: 0,
  distinctItemCount: 0,
  subtotalPaise: 0,
  deliveryFeePaise: 0,
  totalPaise: 0,
  freeDeliveryProgressPercent: 0,
  amountToFreeDeliveryPaise: 49900,
  hasRxItems: false,
  hasUnavailableItems: false,
};

interface MutationResult {
  added: boolean;
  reason?: string;
  status?: number;
}

interface ActionResult {
  ok: boolean;
  reason?: string;
  status?: number;
}

interface WishlistToggleResult extends ActionResult {
  saved: boolean;
}

interface CartState {
  cartId: string | null;
  items: CartItemView[];
  cartTotals: ComputedCartTotals;
  hasPriceChanges: boolean;
  wishlistItems: WishlistItemView[];
  wishlistIds: string[];
  isDrawerOpen: boolean;
  selectedLocationId: string;
  selectedCategorySlug: string;
  syncedCustomerKey: string | null;
  hasHydrated: boolean;
  wishlistSynced: boolean;
  isLoadingCart: boolean;
  isLoadingWishlist: boolean;
  cartError: string | null;
  wishlistError: string | null;
  pendingIds: Record<string, boolean>;

  setHasHydrated: (value: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setSelectedLocation: (locationId: string) => void;
  setSelectedCategory: (slug: string) => void;
  applyCartSnapshot: (snapshot: CartSnapshot) => void;
  applyWishlistItems: (items: WishlistItemView[]) => void;
  syncCustomerStore: (customerKey: string | null) => Promise<void>;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  resetCustomerState: () => void;

  toggleWishlist: (medicineId: string, medicine?: Medicine) => Promise<WishlistToggleResult>;
  removeFromWishlist: (medicineId: string) => Promise<ActionResult>;
  moveWishlistToCart: (medicineId: string) => Promise<ActionResult>;

  addItem: (medicine: Medicine, qty?: number) => Promise<MutationResult>;
  updateQuantity: (medicineId: string, quantity: number) => Promise<ActionResult>;
  removeItem: (medicineId: string) => Promise<ActionResult>;
  clearCart: () => Promise<ActionResult>;
}

const defaultLocationId = DELIVERY_LOCATIONS[0]?.id ?? "loc-hyd";

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: { message?: string } };
    if (payload?.error?.message) return payload.error.message;
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

function buildTotalsFromItems(items: ReadonlyArray<CartItemView>): ComputedCartTotals {
  return computeCartTotals(
    items.map((i) => ({
      unitPricePaise: i.currentUnitPricePaise,
      quantity: i.quantity,
      availableUnits: i.medicine.availableUnits,
      inStock: !i.isUnavailable,
      requiresPrescription: i.medicine.requiresPrescription,
    }))
  );
}

function snapshotToStoreFields(snapshot: CartSnapshot) {
  return {
    cartId: snapshot.cartId,
    items: snapshot.items,
    cartTotals: {
      itemCount: snapshot.itemCount,
      distinctItemCount: snapshot.distinctItemCount,
      subtotalPaise: snapshot.subtotalPaise,
      deliveryFeePaise: snapshot.deliveryFeePaise,
      totalPaise: snapshot.totalPaise,
      freeDeliveryProgressPercent: snapshot.freeDeliveryProgressPercent,
      amountToFreeDeliveryPaise: snapshot.amountToFreeDeliveryPaise,
      hasRxItems: snapshot.hasRxItems,
      hasUnavailableItems: snapshot.hasUnavailableItems,
    },
    hasPriceChanges: snapshot.hasPriceChanges,
    cartError: null,
  };
}

let inFlightSyncKey: string | null = null;
let mutationEpoch = 0;

export const useCartStore = create<CartState>()((set, get) => {
  const setPending = (id: string, value: boolean) => {
    set((state) => {
      const next = { ...state.pendingIds };
      if (value) next[id] = true;
      else delete next[id];
      return { pendingIds: next };
    });
  };

  return {
    cartId: null,
    items: [],
    cartTotals: EMPTY_TOTALS,
    hasPriceChanges: false,
    wishlistItems: [],
    wishlistIds: [],
    isDrawerOpen: false,
    selectedLocationId: defaultLocationId,
    selectedCategorySlug: "all",
    syncedCustomerKey: null,
    hasHydrated: false,
    wishlistSynced: false,
    isLoadingCart: false,
    isLoadingWishlist: false,
    cartError: null,
    wishlistError: null,
    pendingIds: {},

    setHasHydrated: (value) => set({ hasHydrated: value }),
    setDrawerOpen: (open) => set({ isDrawerOpen: open }),
    setSelectedLocation: (locationId) => set({ selectedLocationId: locationId }),
    setSelectedCategory: (slug) => set({ selectedCategorySlug: slug }),

    applyCartSnapshot: (snapshot) => {
      mutationEpoch += 1;
      set({
        ...snapshotToStoreFields(snapshot),
        hasHydrated: true,
        isLoadingCart: false,
      });
    },

    applyWishlistItems: (wishlistItems) => {
      mutationEpoch += 1;
      set({
        wishlistItems,
        wishlistIds: wishlistItems.map((item) => item.medicineId),
        wishlistError: null,
        hasHydrated: true,
        wishlistSynced: true,
        isLoadingWishlist: false,
      });
    },

    resetCustomerState: () => {
      inFlightSyncKey = null;
      mutationEpoch += 1;
      set({
        cartId: null,
        items: [],
        cartTotals: EMPTY_TOTALS,
        hasPriceChanges: false,
        wishlistItems: [],
        wishlistIds: [],
        isDrawerOpen: false,
        syncedCustomerKey: null,
        hasHydrated: false,
        wishlistSynced: false,
        cartError: null,
        wishlistError: null,
        pendingIds: {},
      });
    },

    syncCustomerStore: async (customerKey) => {
      if (!customerKey) {
        if (
          get().syncedCustomerKey !== null ||
          get().items.length > 0 ||
          get().wishlistIds.length > 0
        ) {
          get().resetCustomerState();
        }
        set({ hasHydrated: true });
        return;
      }

      if (get().syncedCustomerKey === customerKey && get().hasHydrated) {
        return;
      }
      if (inFlightSyncKey === customerKey) {
        return;
      }

      inFlightSyncKey = customerKey;
      const startEpoch = mutationEpoch;
      set({ isLoadingCart: true, isLoadingWishlist: true });

      try {
        const [cartRes, wishRes] = await Promise.all([
          fetch("/api/cart", { cache: "no-store" }),
          fetch("/api/wishlist", { cache: "no-store" }),
        ]);

        if (cartRes.ok) {
          const cartData = (await cartRes.json()) as { cart: CartSnapshot };
          if (mutationEpoch === startEpoch) {
            set(snapshotToStoreFields(cartData.cart));
          }
        } else if (cartRes.status === 401) {
          get().resetCustomerState();
          set({ hasHydrated: true });
          return;
        } else {
          set({ cartError: await readApiError(cartRes, "Unable to load your cart.") });
        }

        if (wishRes.ok) {
          const wishData = (await wishRes.json()) as { items: WishlistItemView[] };
          if (mutationEpoch === startEpoch) {
            set({
              wishlistItems: wishData.items,
              wishlistIds: wishData.items.map((w) => w.medicineId),
              wishlistError: null,
              wishlistSynced: true,
            });
          }
        } else if (wishRes.status !== 401) {
          set({ wishlistError: await readApiError(wishRes, "Unable to load wishlist.") });
        }

        set({ syncedCustomerKey: customerKey, hasHydrated: true });
      } catch {
        set({
          cartError: "Unable to sync your cart right now.",
          wishlistError: "Unable to sync your wishlist right now.",
          hasHydrated: true,
        });
      } finally {
        inFlightSyncKey = null;
        set({ isLoadingCart: false, isLoadingWishlist: false });
      }
    },

    refreshCart: async () => {
      set({ isLoadingCart: true, cartError: null });
      try {
        const res = await fetch("/api/cart", { cache: "no-store" });
        if (!res.ok) {
          set({
            cartError: await readApiError(res, "Unable to load your cart."),
            isLoadingCart: false,
          });
          return;
        }
        const data = (await res.json()) as { cart: CartSnapshot };
        get().applyCartSnapshot(data.cart);
      } catch {
        set({ cartError: "Unable to load your cart.", isLoadingCart: false });
      }
    },

    refreshWishlist: async () => {
      set({ isLoadingWishlist: true, wishlistError: null });
      try {
        const res = await fetch("/api/wishlist", { cache: "no-store" });
        if (!res.ok) {
          set({
            wishlistError: await readApiError(res, "Unable to load wishlist."),
            isLoadingWishlist: false,
          });
          return;
        }
        const data = (await res.json()) as { items: WishlistItemView[] };
        get().applyWishlistItems(data.items);
      } catch {
        set({ wishlistError: "Unable to load wishlist.", isLoadingWishlist: false });
      }
    },

    addItem: async (medicine, qty = 1) => {
      if (!medicine.inStock || medicine.availableUnits <= 0) {
        return { added: false, reason: "Out of stock" };
      }

      const prevItems = get().items;
      const prevTotals = get().cartTotals;
      const existing = prevItems.find((item) => item.medicineId === medicine.id);
      const nextQty = (existing?.quantity ?? 0) + qty;

      if (nextQty > medicine.availableUnits) {
        return {
          added: false,
          reason: `Only ${medicine.availableUnits} unit(s) available in current batch`,
        };
      }

      // Optimistic preview
      const optimisticItems: CartItemView[] = existing
        ? prevItems.map((item) =>
            item.medicineId === medicine.id
              ? {
                  ...item,
                  quantity: nextQty,
                  lineTotalPaise: item.currentUnitPricePaise * nextQty,
                }
              : item
          )
        : [
            ...prevItems,
            {
              id: `optimistic-${medicine.id}`,
              medicineId: medicine.id,
              quantity: qty,
              unitPricePaiseAtAdd: medicine.pricePaise,
              currentUnitPricePaise: medicine.pricePaise,
              lineTotalPaise: medicine.pricePaise * qty,
              priceChanged: false,
              priceDeltaPaise: 0,
              isUnavailable: false,
              exceedsAvailableStock: false,
              medicine,
            },
          ];

      setPending(medicine.id, true);
      mutationEpoch += 1;
      set({
        items: optimisticItems,
        cartTotals: buildTotalsFromItems(optimisticItems),
      });

      try {
        const res = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ medicineId: medicine.id, quantity: qty }),
        });

        if (!res.ok) {
          const reason =
            res.status === 401
              ? "Please sign in to save items to your cart."
              : await readApiError(res, "Unable to add medicine to cart.");
          set({ items: prevItems, cartTotals: prevTotals });
          return { added: false, reason, status: res.status };
        }

        const payload = (await res.json()) as { cart: CartSnapshot };
        get().applyCartSnapshot(payload.cart);
        return { added: true };
      } catch {
        set({ items: prevItems, cartTotals: prevTotals });
        return { added: false, reason: "Network error while updating cart." };
      } finally {
        setPending(medicine.id, false);
      }
    },

    updateQuantity: async (medicineId, quantity) => {
      const prevItems = get().items;
      const prevTotals = get().cartTotals;

      const optimisticItems =
        quantity <= 0
          ? prevItems.filter((item) => item.medicineId !== medicineId)
          : prevItems.map((item) =>
              item.medicineId === medicineId
                ? {
                    ...item,
                    quantity,
                    lineTotalPaise: item.currentUnitPricePaise * quantity,
                  }
                : item
            );

      setPending(medicineId, true);
      set({
        items: optimisticItems,
        cartTotals: buildTotalsFromItems(optimisticItems),
      });

      try {
        const res = await fetch(`/api/cart/items/${encodeURIComponent(medicineId)}`, {
          method: quantity <= 0 ? "DELETE" : "PATCH",
          headers: quantity <= 0 ? undefined : { "Content-Type": "application/json" },
          body: quantity <= 0 ? undefined : JSON.stringify({ quantity }),
        });

        if (!res.ok) {
          const reason = await readApiError(res, "Unable to update cart quantity.");
          set({ items: prevItems, cartTotals: prevTotals });
          return { ok: false, reason, status: res.status };
        }

        const payload = (await res.json()) as { cart: CartSnapshot };
        get().applyCartSnapshot(payload.cart);
        return { ok: true };
      } catch {
        set({ items: prevItems, cartTotals: prevTotals });
        return { ok: false, reason: "Network error while updating quantity." };
      } finally {
        setPending(medicineId, false);
      }
    },

    removeItem: async (medicineId) => {
      const prevItems = get().items;
      const prevTotals = get().cartTotals;
      const optimisticItems = prevItems.filter((item) => item.medicineId !== medicineId);

      setPending(medicineId, true);
      set({
        items: optimisticItems,
        cartTotals: buildTotalsFromItems(optimisticItems),
      });

      try {
        const res = await fetch(`/api/cart/items/${encodeURIComponent(medicineId)}`, {
          method: "DELETE",
        });

        if (!res.ok) {
          const reason = await readApiError(res, "Unable to remove item from cart.");
          set({ items: prevItems, cartTotals: prevTotals });
          return { ok: false, reason, status: res.status };
        }

        const payload = (await res.json()) as { cart: CartSnapshot };
        get().applyCartSnapshot(payload.cart);
        return { ok: true };
      } catch {
        set({ items: prevItems, cartTotals: prevTotals });
        return { ok: false, reason: "Network error while removing item." };
      } finally {
        setPending(medicineId, false);
      }
    },

    clearCart: async () => {
      const prevItems = get().items;
      const prevTotals = get().cartTotals;

      set({ items: [], cartTotals: EMPTY_TOTALS });

      try {
        const res = await fetch("/api/cart", { method: "DELETE" });
        if (!res.ok) {
          const reason = await readApiError(res, "Unable to clear your cart.");
          set({ items: prevItems, cartTotals: prevTotals });
          return { ok: false, reason, status: res.status };
        }
        const payload = (await res.json()) as { cart: CartSnapshot };
        get().applyCartSnapshot(payload.cart);
        return { ok: true };
      } catch {
        set({ items: prevItems, cartTotals: prevTotals });
        return { ok: false, reason: "Network error while clearing cart." };
      }
    },

    toggleWishlist: async (medicineId, medicine) => {
      const prevWishlistItems = get().wishlistItems;
      const prevWishlistIds = get().wishlistIds;
      const wasSaved = prevWishlistIds.includes(medicineId);

      const optimisticIds = wasSaved
        ? prevWishlistIds.filter((id) => id !== medicineId)
        : [medicineId, ...prevWishlistIds];

      const optimisticItems = wasSaved
        ? prevWishlistItems.filter((item) => item.medicineId !== medicineId)
        : medicine
          ? [
              {
                id: `optimistic-wish-${medicineId}`,
                medicineId,
                addedAt: new Date().toISOString(),
                isUnavailable: !medicine.inStock || medicine.availableUnits <= 0,
                medicine,
              },
              ...prevWishlistItems,
            ]
          : prevWishlistItems;

      setPending(medicineId, true);
      mutationEpoch += 1;
      set({ wishlistIds: optimisticIds, wishlistItems: optimisticItems });

      try {
        const res = await fetch("/api/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ medicineId, action: "toggle" }),
        });

        if (!res.ok) {
          const reason =
            res.status === 401
              ? "Please sign in to save items to your wishlist."
              : await readApiError(res, "Unable to update wishlist.");
          set({ wishlistIds: prevWishlistIds, wishlistItems: prevWishlistItems });
          return { ok: false, saved: wasSaved, reason, status: res.status };
        }

        const payload = (await res.json()) as { saved: boolean; items: WishlistItemView[] };
        get().applyWishlistItems(payload.items);
        return { ok: true, saved: payload.saved };
      } catch {
        set({ wishlistIds: prevWishlistIds, wishlistItems: prevWishlistItems });
        return { ok: false, saved: wasSaved, reason: "Network error while updating wishlist." };
      } finally {
        setPending(medicineId, false);
      }
    },

    removeFromWishlist: async (medicineId) => {
      const prevWishlistItems = get().wishlistItems;
      const prevWishlistIds = get().wishlistIds;

      setPending(medicineId, true);
      set({
        wishlistIds: prevWishlistIds.filter((id) => id !== medicineId),
        wishlistItems: prevWishlistItems.filter((item) => item.medicineId !== medicineId),
      });

      try {
        const res = await fetch(`/api/wishlist/${encodeURIComponent(medicineId)}`, {
          method: "DELETE",
        });

        if (!res.ok) {
          const reason = await readApiError(res, "Unable to remove item from wishlist.");
          set({ wishlistIds: prevWishlistIds, wishlistItems: prevWishlistItems });
          return { ok: false, reason, status: res.status };
        }

        const payload = (await res.json()) as { items: WishlistItemView[] };
        get().applyWishlistItems(payload.items);
        return { ok: true };
      } catch {
        set({ wishlistIds: prevWishlistIds, wishlistItems: prevWishlistItems });
        return { ok: false, reason: "Network error while removing wishlist item." };
      } finally {
        setPending(medicineId, false);
      }
    },

    moveWishlistToCart: async (medicineId) => {
      setPending(medicineId, true);
      try {
        const res = await fetch(`/api/wishlist/${encodeURIComponent(medicineId)}/move-to-cart`, {
          method: "POST",
        });

        if (!res.ok) {
          const reason = await readApiError(res, "Unable to move medicine to cart.");
          return { ok: false, reason, status: res.status };
        }

        const payload = (await res.json()) as {
          cart: CartSnapshot;
          wishlist: WishlistItemView[];
        };
        get().applyCartSnapshot(payload.cart);
        get().applyWishlistItems(payload.wishlist);
        return { ok: true };
      } catch {
        return { ok: false, reason: "Network error while moving medicine to cart." };
      } finally {
        setPending(medicineId, false);
      }
    },
  };
});
